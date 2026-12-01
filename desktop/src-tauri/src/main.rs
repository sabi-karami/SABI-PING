// SABI PING Desktop — engine controller
// Copyright (C) 2026 Saheb Karami <sahebkarami@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const SOCKS_PORT: u16 = 10808;
const HTTP_PORT: u16 = 10809;
const TOR_PORT: u16 = 19150;
const PSI_SOCKS_PORT: u16 = 10818;
const PSI_HTTP_PORT: u16 = 10819;
const TEST_BASE_PORT: u16 = 31000;
const NO_WINDOW: u32 = 0x0800_0000;

const PSIPHON_PUBKEY: &str = "MIICIDANBgkqhkiG9w0BAQEFAAOCAg0AMIICCAKCAgEAt7Ls+/39r+T6zNW7GiVpJfzq/xvL9SBH5rIFnk0RXYEYavax3WS6HOD35eTAqn8AniOwiH+DOkvgSKF2caqk/y1dfq47Pdymtwzp9ikpB1C5OfAysXzBiwVJlCdajBKvBZDerV1cMvRzCKvKwRmvDmHgphQQ7WfXIGbRbmmk6opMBh3roE42KcotLFtqp0RRwLtcBRNtCdsrVsjiI1Lqz/lH+T61sGjSjQ3CHMuZYSQJZo/KrvzgQXpkaCTdbObxHqb6/+i1qaVOfEsvjoiyzTxJADvSytVtcTjijhPEV6XskJVHE1Zgl+7rATr/pDQkw6DPCNBS1+Y6fy7GstZALQXwEDN/qhQI9kWkHijT8ns+i1vGg00Mk/6J75arLhqcodWsdeG/M/moWgqQAnlZAGVtJI1OgeF5fsPpXu4kctOfuZlGjVZXQNW34aOzm8r8S0eVZitPlbhcPiR4gT/aSMz/wd8lZlzZYsje/Jr8u/YtlwjjreZrGRmG8KMOzukV3lLmMppXFMvl4bxv6YFEmIuTsOhbLTwFgh7KYNjodLj/LsqRVfwz31PgWQFTEPICV7GCvgVlPRxnofqKSjgTWI4mxDhBpVcATvaoBl1L/6WLbFvBsoAUBItWwctO2xalKxF5szhGm8lccoc5MZr8kfE0uxMgsxz4er68iCID+rsCAQM=";

// ───────────────────────────── state ─────────────────────────────

#[derive(Default)]
struct Shared {
    logs: VecDeque<String>,
    tor_progress: u8,
    psiphon_tunnels: u32,
    generation: u64,
}

#[derive(Default)]
struct Session {
    children: Vec<(String, Child)>,
    engine: String,
    mode: String,
    since: u64,
    proxy_set: bool,
    error: Option<String>,
}

#[derive(Default)]
struct AppState {
    shared: Arc<Mutex<Shared>>,
    session: Mutex<Session>,
    testing: Mutex<()>,
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn log_line(shared: &Arc<Mutex<Shared>>, tag: &str, line: &str) {
    let mut s = shared.lock().unwrap();
    let line = line.trim_end();
    if line.is_empty() {
        return;
    }
    let short: String = line.chars().take(400).collect();
    s.logs.push_back(format!("[{tag}] {short}"));
    while s.logs.len() > 800 {
        s.logs.pop_front();
    }
}

// ───────────────────────────── paths ─────────────────────────────

fn clean_path(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy().to_string();
    match s.strip_prefix(r"\\?\") {
        Some(rest) => PathBuf::from(rest),
        None => p,
    }
}

fn engines_dir(app: &AppHandle) -> PathBuf {
    let candidates = [
        app.path().resource_dir().ok().map(|d| d.join("engines")),
        std::env::current_exe().ok().and_then(|e| e.parent().map(|p| p.join("engines"))),
    ];
    for c in candidates.iter().flatten() {
        let c = clean_path(c.clone());
        if c.join(exe_name("xray")).exists() {
            return c;
        }
    }
    clean_path(candidates[1].clone().unwrap_or_else(|| PathBuf::from("engines")))
}

fn data_dir(app: &AppHandle) -> PathBuf {
    let d = app
        .path()
        .app_local_data_dir()
        .map(clean_path)
        .unwrap_or_else(|_| std::env::temp_dir().join("SabiPing"));
    let _ = std::fs::create_dir_all(&d);
    d
}

fn exe_name(base: &str) -> String {
    if cfg!(windows) {
        format!("{base}.exe")
    } else {
        base.to_string()
    }
}

/// 8.3 short path, so tor's ClientTransportPlugin lines survive spaces in paths.
#[cfg(windows)]
fn short_path(p: &Path) -> String {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    extern "system" {
        fn GetShortPathNameW(long: *const u16, short: *mut u16, len: u32) -> u32;
    }
    let wide: Vec<u16> = p.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    let mut buf = vec![0u16; 1024];
    let n = unsafe { GetShortPathNameW(wide.as_ptr(), buf.as_mut_ptr(), buf.len() as u32) };
    if n > 0 && (n as usize) < buf.len() {
        String::from_utf16_lossy(&buf[..n as usize])
    } else {
        p.to_string_lossy().to_string()
    }
}
#[cfg(not(windows))]
fn short_path(p: &Path) -> String {
    p.to_string_lossy().to_string()
}

// ─────────────────────── windows helpers ───────────────────────

#[cfg(windows)]
mod win {
    use std::sync::OnceLock;
    use windows_sys::Win32::System::JobObjects::*;

    static JOB: OnceLock<usize> = OnceLock::new();

    /// Children are placed in a kill-on-close job, so engines never outlive the app.
    pub fn adopt(child: &std::process::Child) {
        use std::os::windows::io::AsRawHandle;
        let job = *JOB.get_or_init(|| unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return 0;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const core::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            job as usize
        });
        if job != 0 {
            unsafe {
                AssignProcessToJobObject(job as _, child.as_raw_handle() as _);
            }
        }
    }

    #[link(name = "shell32")]
    extern "system" {
        fn IsUserAnAdmin() -> i32;
    }
    #[link(name = "wininet")]
    extern "system" {
        fn InternetSetOptionW(h: *const core::ffi::c_void, opt: u32, buf: *const core::ffi::c_void, len: u32) -> i32;
    }

    pub fn is_admin() -> bool {
        unsafe { IsUserAnAdmin() != 0 }
    }

    const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings";

    pub fn set_proxy(on: bool, http_port: u16) {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        if let Ok((k, _)) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(KEY) {
            if on {
                let _ = k.set_value("ProxyServer", &format!("127.0.0.1:{http_port}"));
                let _ = k.set_value(
                    "ProxyOverride",
                    &"localhost;127.*;10.*;172.16.*;172.17.*;172.18.*;172.19.*;172.20.*;172.21.*;172.22.*;172.23.*;172.24.*;172.25.*;172.26.*;172.27.*;172.28.*;172.29.*;172.30.*;172.31.*;192.168.*;<local>",
                );
                let _ = k.set_value("ProxyEnable", &1u32);
            } else {
                let _ = k.set_value("ProxyEnable", &0u32);
            }
        }
        unsafe {
            InternetSetOptionW(std::ptr::null(), 39, std::ptr::null(), 0);
            InternetSetOptionW(std::ptr::null(), 37, std::ptr::null(), 0);
        }
    }

    /// If a previous run crashed while our proxy was set, undo it.
    pub fn clear_stale_proxy(http_port: u16) {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(KEY) {
            let server: String = k.get_value("ProxyServer").unwrap_or_default();
            let enabled: u32 = k.get_value("ProxyEnable").unwrap_or(0);
            if enabled == 1 && server == format!("127.0.0.1:{http_port}") {
                set_proxy(false, http_port);
            }
        }
    }
}

#[cfg(not(windows))]
mod win {
    pub fn adopt(_c: &std::process::Child) {}
    pub fn is_admin() -> bool {
        true
    }
    pub fn set_proxy(_on: bool, _p: u16) {}
    pub fn clear_stale_proxy(_p: u16) {}
}

// ───────────────────────────── processes ─────────────────────────────

fn spawn(state: &AppState, tag: &str, exe: &Path, args: &[String], cwd: &Path) -> Result<Child, String> {
    if !exe.exists() {
        return Err(format!("ENGINE_MISSING:{}", exe.display()));
    }
    let mut cmd = Command::new(exe);
    cmd.args(args).current_dir(cwd).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(NO_WINDOW);
    let mut child = cmd.spawn().map_err(|e| format!("{tag}: {e}"))?;
    win::adopt(&child);
    let outs: Vec<Box<dyn Read + Send>> = vec![
        Box::new(child.stdout.take().unwrap()),
        Box::new(child.stderr.take().unwrap()),
    ];
    for out in outs {
        let shared = state.shared.clone();
        let tag = tag.to_string();
        std::thread::spawn(move || {
            for line in BufReader::new(out).lines().map_while(Result::ok) {
                if tag == "tor" {
                    if let Some(i) = line.find("Bootstrapped ") {
                        let pct: String = line[i + 13..].chars().take_while(|c| c.is_ascii_digit()).collect();
                        if let Ok(p) = pct.parse::<u8>() {
                            shared.lock().unwrap().tor_progress = p;
                        }
                    }
                }
                if tag == "psiphon" && line.contains("\"noticeType\":\"Tunnels\"") {
                    if let Ok(v) = serde_json::from_str::<Value>(&line) {
                        let n = v["data"]["count"].as_u64().unwrap_or(0) as u32;
                        shared.lock().unwrap().psiphon_tunnels = n;
                    }
                }
                if tag == "psiphon" && !line.contains("\"noticeType\":\"Info\"") && line.len() > 300 {
                    continue;
                }
                log_line(&shared, &tag, &line);
            }
        });
    }
    Ok(child)
}

fn port_open(port: u16) -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    TcpStream::connect_timeout(&addr, Duration::from_millis(300)).is_ok()
}

fn stop_all(state: &AppState) {
    state.shared.lock().unwrap().generation += 1;
    let mut s = state.session.lock().unwrap();
    for (_, c) in s.children.iter_mut() {
        let _ = c.kill();
        let _ = c.wait();
    }
    s.children.clear();
    if s.proxy_set {
        win::set_proxy(false, HTTP_PORT);
        s.proxy_set = false;
    }
    s.engine.clear();
    s.mode.clear();
}

fn generation(state: &AppState) -> u64 {
    state.shared.lock().unwrap().generation
}

fn alive(state: &AppState, tag: &str) -> bool {
    let mut s = state.session.lock().unwrap();
    s.children
        .iter_mut()
        .find(|(t, _)| t == tag)
        .map(|(_, c)| matches!(c.try_wait(), Ok(None)))
        .unwrap_or(false)
}

// ───────────────────────────── configs ─────────────────────────────

fn xray_config(upstreams: &[Value], bypass_iran: bool) -> Value {
    let mut outbounds: Vec<Value> = upstreams
        .iter()
        .enumerate()
        .map(|(i, o)| {
            let mut o = o.clone();
            o["tag"] = json!(format!("p{i}"));
            o
        })
        .collect();
    outbounds.push(json!({"tag": "direct", "protocol": "freedom"}));
    outbounds.push(json!({"tag": "block", "protocol": "blackhole"}));
    let sniff = json!({"enabled": true, "destOverride": ["http", "tls", "quic"], "routeOnly": true});
    let mut rules = vec![json!({"type": "field", "ip": ["geoip:private"], "outboundTag": "direct"})];
    if bypass_iran {
        rules.push(json!({"type": "field", "domain": ["geosite:category-ir", "regexp:\\.ir$"], "outboundTag": "direct"}));
        rules.push(json!({"type": "field", "ip": ["geoip:ir"], "outboundTag": "direct"}));
    }
    let mut cfg = json!({
        "log": {"loglevel": "warning"},
        "inbounds": [
            {"tag": "socks", "listen": "127.0.0.1", "port": SOCKS_PORT, "protocol": "socks", "settings": {"udp": true}, "sniffing": sniff},
            {"tag": "http", "listen": "127.0.0.1", "port": HTTP_PORT, "protocol": "http", "sniffing": sniff}
        ],
        "outbounds": outbounds,
        "routing": {"domainStrategy": "AsIs", "rules": rules}
    });
    if upstreams.len() > 1 {
        cfg["observatory"] = json!({
            "subjectSelector": ["p"],
            "probeUrl": "https://www.gstatic.com/generate_204",
            "probeInterval": "45s",
            "enableConcurrency": true
        });
        cfg["routing"]["balancers"] = json!([{"tag": "best", "selector": ["p"], "strategy": {"type": "leastPing"}, "fallbackTag": "p0"}]);
        cfg["routing"]["rules"].as_array_mut().unwrap().push(json!({"type": "field", "network": "tcp,udp", "balancerTag": "best"}));
    } else {
        cfg["routing"]["rules"].as_array_mut().unwrap().push(json!({"type": "field", "network": "tcp,udp", "outboundTag": "p0"}));
    }
    cfg
}

fn singbox_config() -> Value {
    json!({
        "log": {"level": "warn", "timestamp": true},
        "dns": {
            "servers": [
                {"type": "https", "tag": "remote", "server": "1.1.1.1", "detour": "proxy"},
                {"type": "local", "tag": "local"}
            ],
            "final": "remote",
            "strategy": "ipv4_only"
        },
        "inbounds": [{
            "type": "tun", "tag": "tun-in", "interface_name": "SabiPing",
            "address": ["172.19.0.1/30", "fdfe:dcba:9876::1/126"],
            "mtu": 9000, "auto_route": true, "strict_route": true, "stack": "mixed"
        }],
        "outbounds": [
            {"type": "socks", "tag": "proxy", "server": "127.0.0.1", "server_port": SOCKS_PORT, "version": "5"},
            {"type": "direct", "tag": "direct"}
        ],
        "route": {
            "auto_detect_interface": true,
            "default_domain_resolver": "local",
            "final": "proxy",
            "rules": [
                {"action": "sniff"},
                {"protocol": "dns", "action": "hijack-dns"},
                {"ip_is_private": true, "outbound": "direct"},
                {"process_name": ["xray.exe", "tor.exe", "lyrebird.exe", "conjure-client.exe", "psiphon-tunnel-core.exe", "sabi-ping.exe", "SABI PING.exe", "SABI-PING.exe"], "outbound": "direct"}
            ]
        }
    })
}

fn tor_bridges(engines: &Path, transport: &str, custom: &str) -> Vec<String> {
    if transport == "custom" {
        return custom
            .lines()
            .map(|l| l.trim().trim_start_matches("Bridge ").trim().to_string())
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .collect();
    }
    let pt = engines.join("tor").join("tor").join("pluggable_transports").join("pt_config.json");
    let Ok(text) = std::fs::read_to_string(pt) else { return vec![] };
    let Ok(v) = serde_json::from_str::<Value>(&text) else { return vec![] };
    v["bridges"][transport]
        .as_array()
        .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
        .unwrap_or_default()
}

// ───────────────────────────── probing ─────────────────────────────

fn socks_latency(port: u16, timeout: Duration) -> Option<u32> {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_secs(2)).ok()?;
    s.set_read_timeout(Some(timeout)).ok()?;
    s.set_write_timeout(Some(timeout)).ok()?;
    s.write_all(&[5, 1, 0]).ok()?;
    let mut b = [0u8; 2];
    s.read_exact(&mut b).ok()?;
    if b != [5, 0] {
        return None;
    }
    let host = b"cp.cloudflare.com";
    let mut req = vec![5, 1, 0, 3, host.len() as u8];
    req.extend_from_slice(host);
    req.extend_from_slice(&80u16.to_be_bytes());
    let t0 = Instant::now();
    s.write_all(&req).ok()?;
    let mut h = [0u8; 4];
    s.read_exact(&mut h).ok()?;
    if h[1] != 0 {
        return None;
    }
    let skip = match h[3] {
        1 => 6,
        4 => 18,
        3 => {
            let mut l = [0u8; 1];
            s.read_exact(&mut l).ok()?;
            l[0] as usize + 2
        }
        _ => return None,
    };
    let mut rest = vec![0u8; skip];
    s.read_exact(&mut rest).ok()?;
    s.write_all(b"GET /generate_204 HTTP/1.1\r\nHost: cp.cloudflare.com\r\nUser-Agent: SabiPing/1.0\r\nConnection: close\r\n\r\n").ok()?;
    let mut resp = [0u8; 12];
    s.read_exact(&mut resp).ok()?;
    if !resp.starts_with(b"HTTP/1.") || !(resp[9..12] == *b"204" || resp[9..12] == *b"200") {
        return None;
    }
    Some(t0.elapsed().as_millis().max(1) as u32)
}

fn test_config(outs: &[Value], offset: usize) -> Value {
    let mut inbounds = vec![];
    let mut outbounds = vec![];
    let mut rules = vec![];
    for (i, o) in outs.iter().enumerate() {
        let port = TEST_BASE_PORT + (offset + i) as u16;
        inbounds.push(json!({"tag": format!("in{i}"), "listen": "127.0.0.1", "port": port, "protocol": "socks", "settings": {"udp": false}}));
        let mut o = o.clone();
        o["tag"] = json!(format!("t{i}"));
        outbounds.push(o);
        rules.push(json!({"type": "field", "inboundTag": [format!("in{i}")], "outboundTag": format!("t{i}")}));
    }
    json!({"log": {"loglevel": "none"}, "inbounds": inbounds, "outbounds": outbounds, "routing": {"rules": rules}})
}

fn test_batch(app: &AppHandle, state: &AppState, outs: &[Value], offset: usize) -> Vec<Option<u32>> {
    if outs.is_empty() {
        return vec![];
    }
    let cfg = test_config(outs, offset);
    let dir = data_dir(app);
    let path = dir.join(format!("xray-test-{offset}.json"));
    if std::fs::write(&path, cfg.to_string()).is_err() {
        return vec![None; outs.len()];
    }
    let engines = engines_dir(app);
    let child = spawn(state, "test", &engines.join(exe_name("xray")), &["run".into(), "-c".into(), path.to_string_lossy().into()], &engines);
    let Ok(mut child) = child else { return vec![None; outs.len()] };
    let first = TEST_BASE_PORT + offset as u16;
    let t = Instant::now();
    let mut started = false;
    while t.elapsed() < Duration::from_secs(6) {
        if port_open(first) {
            started = true;
            break;
        }
        if let Ok(Some(_)) = child.try_wait() {
            break;
        }
        std::thread::sleep(Duration::from_millis(120));
    }
    if !started {
        let _ = child.kill();
        let _ = child.wait();
        let _ = std::fs::remove_file(&path);
        if outs.len() == 1 {
            return vec![None];
        }
        // One bad config can stop the whole batch: split and retry.
        let mid = outs.len() / 2;
        let mut a = test_batch(app, state, &outs[..mid], offset);
        a.extend(test_batch(app, state, &outs[mid..], offset + mid));
        return a;
    }
    let handles: Vec<_> = (0..outs.len())
        .map(|i| {
            let port = first + i as u16;
            std::thread::spawn(move || socks_latency(port, Duration::from_secs(7)))
        })
        .collect();
    let res = handles.into_iter().map(|h| h.join().ok().flatten()).collect();
    let _ = child.kill();
    let _ = child.wait();
    let _ = std::fs::remove_file(&path);
    res
}

// ───────────────────────────── commands ─────────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartReq {
    engine: String,
    #[serde(default)]
    outbounds: Vec<Value>,
    #[serde(default)]
    mode: String,
    #[serde(default = "yes")]
    bypass_iran: bool,
    #[serde(default)]
    tor_transport: String,
    #[serde(default)]
    custom_bridges: String,
}
fn yes() -> bool {
    true
}

fn wait_until(state: &AppState, gen: u64, secs: u64, tag: &str, ready: impl Fn(&Shared) -> bool) -> Result<(), String> {
    let t = Instant::now();
    loop {
        if generation(state) != gen {
            return Err("CANCELLED".into());
        }
        if ready(&state.shared.lock().unwrap()) {
            return Ok(());
        }
        if !alive(state, tag) {
            return Err(format!("ENGINE_EXITED:{tag}"));
        }
        if t.elapsed() > Duration::from_secs(secs) {
            return Err(format!("TIMEOUT:{tag}"));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

fn add_child(state: &AppState, tag: &str, child: Child) {
    state.session.lock().unwrap().children.push((tag.to_string(), child));
}

fn start_blocking(app: &AppHandle, req: StartReq) -> Result<(), String> {
    let state = app.state::<AppState>();
    stop_all(&state);
    if req.mode == "tun" && !win::is_admin() {
        return Err("NEED_ADMIN".into());
    }
    let gen = {
        let mut s = state.shared.lock().unwrap();
        s.tor_progress = 0;
        s.psiphon_tunnels = 0;
        s.generation
    };
    state.session.lock().unwrap().error = None;
    let engines = engines_dir(app);
    let data = data_dir(app);
    log_line(&state.shared, "app", &format!("starting {} ({})", req.engine, if req.mode == "tun" { "tun" } else { "proxy" }));

    let upstreams: Vec<Value> = match req.engine.as_str() {
        "xray" => {
            if req.outbounds.is_empty() {
                return Err("NO_SERVERS".into());
            }
            req.outbounds.clone()
        }
        "tor" => {
            let tor_root = engines.join("tor");
            let pt = tor_root.join("tor").join("pluggable_transports");
            let lyre = short_path(&pt.join("lyrebird.exe"));
            let tor_data = data.join("tor");
            let _ = std::fs::create_dir_all(&tor_data);
            let mut rc = vec![
                format!("SocksPort 127.0.0.1:{TOR_PORT}"),
                format!("DataDirectory {}", tor_data.display()),
                format!("GeoIPFile {}", tor_root.join("data").join("geoip").display()),
                format!("GeoIPv6File {}", tor_root.join("data").join("geoip6").display()),
                "Log notice stdout".into(),
                "AvoidDiskWrites 1".into(),
                format!("ClientTransportPlugin meek_lite,obfs2,obfs3,obfs4,scramblesuit,webtunnel exec {lyre}"),
                format!("ClientTransportPlugin snowflake exec {lyre}"),
            ];
            let transport = if req.tor_transport.is_empty() { "snowflake" } else { req.tor_transport.as_str() };
            if transport != "none" {
                let bridges = tor_bridges(&engines, transport, &req.custom_bridges);
                if bridges.is_empty() {
                    return Err("NO_BRIDGES".into());
                }
                rc.push("UseBridges 1".into());
                rc.extend(bridges.into_iter().map(|b| format!("Bridge {b}")));
            }
            let torrc = data.join("torrc");
            std::fs::write(&torrc, rc.join("\n") + "\n").map_err(|e| e.to_string())?;
            let child = spawn(&state, "tor", &tor_root.join("tor").join(exe_name("tor")), &["-f".into(), torrc.to_string_lossy().into()], &tor_root)?;
            add_child(&state, "tor", child);
            wait_until(&state, gen, 180, "tor", |s| s.tor_progress >= 100)?;
            vec![json!({"protocol": "socks", "settings": {"servers": [{"address": "127.0.0.1", "port": TOR_PORT}]}})]
        }
        "psiphon" => {
            let psi_data = data.join("psiphon");
            let _ = std::fs::create_dir_all(&psi_data);
            let cfg = json!({
                "PropagationChannelId": "FFFFFFFFFFFFFFFF",
                "SponsorId": "1111111111111111",
                "EgressRegion": "",
                "ClientVersion": "1",
                "DataRootDirectory": psi_data.to_string_lossy(),
                "LocalSocksProxyPort": PSI_SOCKS_PORT,
                "LocalHttpProxyPort": PSI_HTTP_PORT,
                "RemoteServerListURL": "",
                "RemoteServerListSignaturePublicKey": PSIPHON_PUBKEY,
                "ServerEntrySignaturePublicKey": "sHuUVTWaRyh5pZwy4UguSgkwmBe0EHtJJkoF5WrxmvA=",
                "ExchangeObfuscationKey": "DpXzloJk1Hw6aSzmKKky0xcahsEHubch81Mi6K0XMlU=",
                "EstablishTunnelTimeoutSeconds": 0,
                "ConnectionWorkerPoolSize": 12,
                "DeviceRegion": "IR",
                "EmitDiagnosticNotices": false,
                "InproxyEnabled": false
            });
            let path = data.join("psiphon.json");
            std::fs::write(&path, serde_json::to_string_pretty(&cfg).unwrap()).map_err(|e| e.to_string())?;
            let dir = engines.join("psiphon");
            let child = spawn(&state, "psiphon", &dir.join(exe_name("psiphon-tunnel-core")), &["-config".into(), path.to_string_lossy().into()], &psi_data)?;
            add_child(&state, "psiphon", child);
            wait_until(&state, gen, 120, "psiphon", |s| s.psiphon_tunnels >= 1)?;
            vec![json!({"protocol": "socks", "settings": {"servers": [{"address": "127.0.0.1", "port": PSI_SOCKS_PORT}]}})]
        }
        other => return Err(format!("UNKNOWN_ENGINE:{other}")),
    };

    let xcfg = data.join("xray.json");
    std::fs::write(&xcfg, serde_json::to_string_pretty(&xray_config(&upstreams, req.bypass_iran)).unwrap()).map_err(|e| e.to_string())?;
    let child = spawn(&state, "xray", &engines.join(exe_name("xray")), &["run".into(), "-c".into(), xcfg.to_string_lossy().into()], &engines)?;
    add_child(&state, "xray", child);
    let t = Instant::now();
    while !port_open(SOCKS_PORT) {
        if generation(&state) != gen {
            return Err("CANCELLED".into());
        }
        if !alive(&state, "xray") || t.elapsed() > Duration::from_secs(8) {
            stop_all(&state);
            return Err("XRAY_FAILED".into());
        }
        std::thread::sleep(Duration::from_millis(150));
    }

    if req.mode == "tun" {
        let scfg = data.join("sing-box.json");
        std::fs::write(&scfg, serde_json::to_string_pretty(&singbox_config()).unwrap()).map_err(|e| e.to_string())?;
        let sb_dir = data.join("sing-box");
        let _ = std::fs::create_dir_all(&sb_dir);
        let child = spawn(
            &state,
            "sing-box",
            &engines.join(exe_name("sing-box")),
            &["run".into(), "-c".into(), scfg.to_string_lossy().into(), "-D".into(), sb_dir.to_string_lossy().into()],
            &engines,
        )?;
        add_child(&state, "sing-box", child);
        std::thread::sleep(Duration::from_millis(1800));
        if !alive(&state, "sing-box") {
            stop_all(&state);
            return Err("TUN_FAILED".into());
        }
    } else {
        win::set_proxy(true, HTTP_PORT);
        state.session.lock().unwrap().proxy_set = true;
    }
    if generation(&state) != gen {
        stop_all(&state);
        return Err("CANCELLED".into());
    }
    let mut s = state.session.lock().unwrap();
    s.engine = req.engine.clone();
    s.mode = if req.mode == "tun" { "tun".into() } else { "proxy".into() };
    s.since = now_secs();
    Ok(())
}

#[tauri::command]
async fn start(app: AppHandle, req: StartReq) -> Result<(), String> {
    let a = app.clone();
    let r = tauri::async_runtime::spawn_blocking(move || start_blocking(&a, req)).await.map_err(|e| e.to_string())?;
    if let Err(e) = &r {
        if e != "CANCELLED" {
            stop_all(&app.state::<AppState>());
        }
        log_line(&app.state::<AppState>().shared, "app", &format!("start failed: {e}"));
    }
    r
}

#[tauri::command]
async fn stop(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || stop_all(&app.state::<AppState>())).await.map_err(|e| e.to_string())
}

#[tauri::command]
fn status(state: tauri::State<'_, AppState>) -> Value {
    let (tor, psi) = {
        let s = state.shared.lock().unwrap();
        (s.tor_progress, s.psiphon_tunnels)
    };
    let mut crashed = None;
    {
        let mut s = state.session.lock().unwrap();
        if !s.engine.is_empty() {
            for (tag, c) in s.children.iter_mut() {
                if !matches!(c.try_wait(), Ok(None)) {
                    crashed = Some(tag.clone());
                }
            }
        }
    }
    if let Some(tag) = crashed {
        stop_all(&state);
        state.session.lock().unwrap().error = Some(format!("ENGINE_EXITED:{tag}"));
    }
    let s = state.session.lock().unwrap();
    json!({
        "running": !s.engine.is_empty(),
        "engine": s.engine,
        "mode": s.mode,
        "since": s.since,
        "torProgress": tor,
        "psiphonTunnels": psi,
        "error": s.error,
        "admin": win::is_admin(),
    })
}

#[tauri::command]
fn logs(state: tauri::State<'_, AppState>) -> Vec<String> {
    state.shared.lock().unwrap().logs.iter().cloned().collect()
}

#[tauri::command]
async fn probe() -> Option<u32> {
    tauri::async_runtime::spawn_blocking(|| socks_latency(SOCKS_PORT, Duration::from_secs(8))).await.ok().flatten()
}

#[tauri::command]
async fn test_servers(app: AppHandle, outbounds: Vec<Value>) -> Result<Vec<Option<u32>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let _guard = state.testing.lock().unwrap();
        let mut res = vec![];
        for chunk in outbounds.chunks(120) {
            res.extend(test_batch(&app, &state, chunk, 0));
        }
        res
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn fetch_text(url: String) -> Result<String, String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("BAD_URL".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let direct = ureq::AgentBuilder::new().timeout(Duration::from_secs(15)).user_agent("SabiPing/1.0").build();
        let mut agents = vec![direct];
        if port_open(SOCKS_PORT) {
            if let Ok(p) = ureq::Proxy::new(format!("socks5://127.0.0.1:{SOCKS_PORT}")) {
                agents.insert(0, ureq::AgentBuilder::new().proxy(p).timeout(Duration::from_secs(20)).user_agent("SabiPing/1.0").build());
            }
        }
        let mut last = String::new();
        for a in agents {
            match a.get(&url).call() {
                Ok(r) => {
                    let mut body = String::new();
                    let mut reader = r.into_reader().take(16 * 1024 * 1024);
                    if reader.read_to_string(&mut body).is_ok() {
                        return Ok(body);
                    }
                }
                Err(e) => last = e.to_string(),
            }
        }
        Err(last)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn is_admin() -> bool {
    win::is_admin()
}

#[tauri::command]
fn relaunch_admin(app: AppHandle) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe = clean_path(exe).to_string_lossy().replace('\'', "''");
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &format!("Start-Process -FilePath '{exe}' -Verb RunAs")]);
    #[cfg(windows)]
    cmd.creation_flags(NO_WINDOW);
    let ok = cmd.status().map(|s| s.success()).unwrap_or(false);
    if ok {
        stop_all(&app.state::<AppState>());
        app.exit(0);
        Ok(())
    } else {
        Err("UAC_DECLINED".into())
    }
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let allowed = ["https://", "http://", "mailto:", "tel:", "tg://"];
    if !allowed.iter().any(|p| url.starts_with(p)) {
        return Err("BAD_URL".into());
    }
    let mut cmd = Command::new("rundll32");
    cmd.args(["url.dll,FileProtocolHandler", &url]);
    #[cfg(windows)]
    cmd.creation_flags(NO_WINDOW);
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn engine_versions(app: AppHandle) -> String {
    std::fs::read_to_string(engines_dir(&app).join("VERSIONS.txt")).unwrap_or_default()
}

/// `sabi-ping --dump-configs <dir> <outbounds.json>` writes the generated engine
/// configs so CI can validate them with the real `xray -test` / `sing-box check`.
fn dump_configs(dir: &str, outbounds: &str) -> std::io::Result<()> {
    let dir = PathBuf::from(dir);
    std::fs::create_dir_all(&dir)?;
    let ups: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(outbounds)?).unwrap_or_default();
    let n = ups.len().min(30);
    std::fs::write(dir.join("xray-balancer.json"), serde_json::to_string_pretty(&xray_config(&ups[..n], true)).unwrap())?;
    if n > 0 {
        std::fs::write(dir.join("xray-single.json"), serde_json::to_string_pretty(&xray_config(&ups[..1], false)).unwrap())?;
    }
    let tor = vec![json!({"protocol": "socks", "settings": {"servers": [{"address": "127.0.0.1", "port": TOR_PORT}]}})];
    std::fs::write(dir.join("xray-tor.json"), serde_json::to_string_pretty(&xray_config(&tor, true)).unwrap())?;
    std::fs::write(dir.join("xray-test.json"), serde_json::to_string_pretty(&test_config(&ups[..ups.len().min(120)], 0)).unwrap())?;
    std::fs::write(dir.join("sing-box.json"), serde_json::to_string_pretty(&singbox_config()).unwrap())?;
    Ok(())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 4 && args[1] == "--dump-configs" {
        let code = if dump_configs(&args[2], &args[3]).is_ok() { 0 } else { 1 };
        std::process::exit(code);
    }
    win::clear_stale_proxy(HTTP_PORT);
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            start, stop, status, logs, probe, test_servers, fetch_text, is_admin, relaunch_admin, open_url, engine_versions
        ])
        .build(tauri::generate_context!())
        .expect("failed to start SABI PING")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                stop_all(&app.state::<AppState>());
            }
        });
}
