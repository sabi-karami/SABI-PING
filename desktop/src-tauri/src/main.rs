// SABI PING Desktop — engine controller
// Copyright (C) 2026 Saheb Karami <sahebkarami@gmail.com>
// SPDX-License-Identifier: AGPL-3.0-or-later
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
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
const PRE_PORT: u16 = 10828;
const GEPH_PORT: u16 = 10838;
const GEPH_CTRL_PORT: u16 = 10839;
const GEPH_REG_PORT: u16 = 10849;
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
    aux: Mutex<Vec<(String, Child)>>,
    speed: Arc<Mutex<SpeedState>>,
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

/// Options of the local Xray hub (the socks/http entry every engine sits behind).
#[derive(Default)]
struct HubOpts {
    bypass_iran: bool,
    extra_outbounds: Vec<Value>,
    extra_rules: Vec<Value>,
    direct_domains: Vec<String>,
    lan_port: Option<u16>,
}

fn xray_config(upstreams: &[Value], o: &HubOpts) -> Value {
    let mut outbounds: Vec<Value> = upstreams
        .iter()
        .enumerate()
        .map(|(i, u)| {
            let mut u = u.clone();
            u["tag"] = json!(format!("p{i}"));
            u
        })
        .collect();
    outbounds.extend(o.extra_outbounds.iter().cloned());
    outbounds.push(json!({"tag": "direct", "protocol": "freedom"}));
    outbounds.push(json!({"tag": "block", "protocol": "blackhole"}));
    let sniff = json!({"enabled": true, "destOverride": ["http", "tls", "quic"], "routeOnly": true});
    let mut rules = vec![json!({"type": "field", "ip": ["geoip:private"], "outboundTag": "direct"})];
    let domains: Vec<String> = o
        .direct_domains
        .iter()
        .map(|d| d.trim().trim_start_matches('.').to_lowercase())
        .filter(|d| !d.is_empty() && d.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-'))
        .take(500)
        .map(|d| format!("domain:{d}"))
        .collect();
    if !domains.is_empty() {
        rules.push(json!({"type": "field", "domain": domains, "outboundTag": "direct"}));
    }
    if o.bypass_iran {
        rules.push(json!({"type": "field", "domain": ["geosite:category-ir", "regexp:\\.ir$"], "outboundTag": "direct"}));
        rules.push(json!({"type": "field", "ip": ["geoip:ir"], "outboundTag": "direct"}));
    }
    rules.extend(o.extra_rules.iter().cloned());
    let mut inbounds = vec![
        json!({"tag": "socks", "listen": "127.0.0.1", "port": SOCKS_PORT, "protocol": "socks", "settings": {"udp": true}, "sniffing": sniff}),
        json!({"tag": "http", "listen": "127.0.0.1", "port": HTTP_PORT, "protocol": "http", "sniffing": sniff}),
    ];
    if let Some(p) = o.lan_port {
        inbounds.push(json!({"tag": "lan-socks", "listen": "0.0.0.0", "port": p, "protocol": "socks", "settings": {"udp": true}, "sniffing": sniff}));
        inbounds.push(json!({"tag": "lan-http", "listen": "0.0.0.0", "port": p.wrapping_add(1), "protocol": "http", "sniffing": sniff}));
    }
    let mut cfg = json!({
        "log": {"loglevel": "warning"},
        "inbounds": inbounds,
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

/// Direct (no server): Xray freedom outbounds whose TCP is reshaped by `finalmask`
/// fragment masks, the same four ClientHello presets as the Android engine.
fn direct_upstreams(preset: &str) -> Vec<Value> {
    let presets: [(&str, &str, Vec<&str>, Vec<&str>, u32); 4] = [
        ("record-small", "tlshello", vec!["6", "98", "48-96"], vec!["0"], 7),
        ("record-medium", "tlshello", vec!["48-128"], vec!["0"], 6),
        ("tcp-small", "1-1", vec!["32-64"], vec!["1-2"], 6),
        ("tcp-medium", "1-1", vec!["80-160"], vec!["1-2"], 5),
    ];
    let make = |p: &(&str, &str, Vec<&str>, Vec<&str>, u32)| {
        json!({
            "protocol": "freedom",
            "settings": {},
            "streamSettings": {
                "finalmask": {"tcp": [{"type": "fragment", "settings": {"packets": p.1, "lengths": p.2, "delays": p.3, "maxSplit": p.4.to_string()}}]},
                "sockopt": {"domainStrategy": "ForceIPv4", "happyEyeballs": {"tryDelayMs": 300, "prioritizeIPv6": false, "interleave": 4, "maxConcurrentTry": 20}}
            }
        })
    };
    let picked: Vec<Value> = presets.iter().filter(|p| p.0 == preset).map(make).collect();
    if picked.is_empty() {
        presets.iter().map(make).collect()
    } else {
        picked
    }
}

fn udp_noise_outbound() -> Value {
    let noise: Vec<Value> = (0..24).map(|_| json!({"rand": "1200-1230", "delay": "10"})).collect();
    json!({
        "tag": "direct-udp-noise",
        "protocol": "freedom",
        "settings": {},
        "streamSettings": {
            "sockopt": {"domainStrategy": "ForceIPv4"},
            "finalmask": {"udp": [{"type": "noise", "settings": {"reset": "28", "noise": noise}}]}
        }
    })
}

#[derive(Deserialize, Serialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
struct WgSpec {
    private_key: String,
    addresses: Vec<String>,
    peer_public_key: String,
    preshared_key: String,
    endpoint: String,
    reserved: Vec<u8>,
    mtu: u32,
    junk: bool,
    keep_alive: u32,
}

/// Xray WireGuard outbound (WARP, Windscribe, imported .conf). `junk` sends a few random
/// 40-70 byte packets before each flow (Windscribe's "Iran junk packets").
fn wg_outbound(w: &WgSpec) -> (Value, Vec<Value>) {
    let mut peer = json!({"publicKey": w.peer_public_key, "endpoint": w.endpoint, "allowedIPs": ["0.0.0.0/0", "::/0"]});
    if !w.preshared_key.is_empty() {
        peer["preSharedKey"] = json!(w.preshared_key);
    }
    if w.keep_alive > 0 {
        peer["keepAlive"] = json!(w.keep_alive);
    }
    let v6 = w.addresses.iter().any(|a| a.contains(':'));
    let mut settings = json!({
        "secretKey": w.private_key,
        "address": w.addresses,
        "peers": [peer],
        "mtu": if w.mtu == 0 { 1280 } else { w.mtu },
        "noKernelTun": true,
        "domainStrategy": if v6 { "ForceIP" } else { "ForceIPv4" }
    });
    if w.reserved.len() == 3 {
        settings["reserved"] = json!(w.reserved);
    }
    let mut out = json!({"protocol": "wireguard", "settings": settings});
    let mut extras = vec![];
    if w.junk {
        out["streamSettings"] = json!({"sockopt": {"dialerProxy": "wg-junk"}});
        let noises: Vec<Value> = (0..4).map(|_| json!({"type": "rand", "packet": "40-70", "delay": "1-3"})).collect();
        extras.push(json!({"tag": "wg-junk", "protocol": "freedom", "settings": {"domainStrategy": "UseIPv4", "noises": noises}}));
    }
    (out, extras)
}

/// A one-hop Xray that exposes `out` as a local socks port (used under Psiphon).
fn chain_config(port: u16, out: Value, extras: Vec<Value>) -> Value {
    let mut out = out;
    out["tag"] = json!("up");
    let mut outs = vec![out];
    outs.extend(extras);
    outs.push(json!({"tag": "direct", "protocol": "freedom"}));
    json!({
        "log": {"loglevel": "warning"},
        "inbounds": [{"tag": "in", "listen": "127.0.0.1", "port": port, "protocol": "socks", "settings": {"udp": true}}],
        "outbounds": outs,
        "routing": {"rules": [{"type": "field", "inboundTag": ["in"], "outboundTag": "up"}]}
    })
}

fn singbox_config(bypass_apps: &[String], block_quic: bool) -> Value {
    let mut procs: Vec<String> = ["xray.exe", "tor.exe", "lyrebird.exe", "conjure-client.exe", "psiphon-tunnel-core.exe", "geph5-client.exe", "sabi-ping.exe", "SABI PING.exe", "SABI-PING.exe"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    for a in bypass_apps {
        let a = a.trim();
        if !a.is_empty() && !a.contains(['/', '\\', '"']) && !procs.iter().any(|p| p.eq_ignore_ascii_case(a)) {
            procs.push(a.to_string());
        }
    }
    let mut rules = vec![
        json!({"action": "sniff"}),
        json!({"protocol": "dns", "action": "hijack-dns"}),
        json!({"ip_is_private": true, "outbound": "direct"}),
        json!({"process_name": procs, "outbound": "direct"}),
    ];
    if block_quic {
        rules.push(json!({"network": "udp", "port": 443, "action": "reject"}));
    }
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
            "rules": rules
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

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct StartReq {
    engine: String,
    outbounds: Vec<Value>,
    mode: String,
    #[serde(default = "yes")]
    bypass_iran: bool,
    tor_transport: String,
    custom_bridges: String,
    wg: Option<WgSpec>,
    direct_preset: String,
    udp_noise: bool,
    geph_config: Option<Value>,
    bypass_apps: Vec<String>,
    direct_domains: Vec<String>,
    lan_share: bool,
    lan_port: u16,
    block_quic: bool,
    psiphon_region: String,
}
fn yes() -> bool {
    true
}

fn wait_port(state: &AppState, gen: u64, port: u16, secs: u64, tag: &str) -> Result<(), String> {
    let t = Instant::now();
    loop {
        if generation(state) != gen {
            return Err("CANCELLED".into());
        }
        if port_open(port) {
            return Ok(());
        }
        if !alive(state, tag) {
            return Err(format!("ENGINE_EXITED:{tag}"));
        }
        if t.elapsed() > Duration::from_secs(secs) {
            return Err(format!("TIMEOUT:{tag}"));
        }
        std::thread::sleep(Duration::from_millis(200));
    }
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

    let mut hub_extra: Vec<Value> = vec![];
    let mut hub_rules: Vec<Value> = vec![];
    let upstreams: Vec<Value> = match req.engine.as_str() {
        "xray" => {
            if req.outbounds.is_empty() {
                return Err("NO_SERVERS".into());
            }
            req.outbounds.clone()
        }
        "direct" => direct_upstreams(&req.direct_preset),
        "wireguard" => {
            let w = req.wg.clone().ok_or("NO_WG")?;
            if w.private_key.is_empty() || w.peer_public_key.is_empty() || w.endpoint.is_empty() {
                return Err("NO_WG".into());
            }
            let (out, extras) = wg_outbound(&w);
            hub_extra.extend(extras);
            vec![out]
        }
        "geph" => {
            let mut cfg = req.geph_config.clone().ok_or("NO_GEPH")?;
            let gdata = data.join("geph");
            let _ = std::fs::create_dir_all(&gdata);
            cfg["socks5_listen"] = json!(format!("127.0.0.1:{GEPH_PORT}"));
            cfg["control_listen"] = json!(format!("127.0.0.1:{GEPH_CTRL_PORT}"));
            cfg["control_listen_unix"] = Value::Null;
            cfg["dry_run"] = json!(false);
            if cfg["cache"].is_null() {
                cfg["cache"] = json!(gdata.join("cache.db").to_string_lossy());
            }
            let path = data.join("geph.json");
            std::fs::write(&path, serde_json::to_string_pretty(&cfg).unwrap()).map_err(|e| e.to_string())?;
            let exe = engines.join("geph").join(exe_name("geph5-client"));
            let child = spawn(&state, "geph", &exe, &["--config".into(), path.to_string_lossy().into()], &gdata)?;
            add_child(&state, "geph", child);
            wait_port(&state, gen, GEPH_PORT, 90, "geph")?;
            vec![json!({"protocol": "socks", "settings": {"servers": [{"address": "127.0.0.1", "port": GEPH_PORT}]}})]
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
            let mut cfg = cfg;
            if let Some(w) = &req.wg {
                let (out, extras) = wg_outbound(w);
                let pcfg = data.join("xray-pre.json");
                std::fs::write(&pcfg, serde_json::to_string_pretty(&chain_config(PRE_PORT, out, extras)).unwrap()).map_err(|e| e.to_string())?;
                let child = spawn(&state, "pre", &engines.join(exe_name("xray")), &["run".into(), "-c".into(), pcfg.to_string_lossy().into()], &engines)?;
                add_child(&state, "pre", child);
                wait_port(&state, gen, PRE_PORT, 10, "pre")?;
                cfg["UpstreamProxyURL"] = json!(format!("socks5://127.0.0.1:{PRE_PORT}"));
            }
            if !req.psiphon_region.is_empty() {
                cfg["EgressRegion"] = json!(req.psiphon_region);
            }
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

    if req.engine == "direct" && req.udp_noise {
        hub_extra.push(udp_noise_outbound());
        hub_rules.push(json!({"type": "field", "network": "udp", "outboundTag": "direct-udp-noise"}));
    }
    let hub = HubOpts {
        bypass_iran: req.bypass_iran,
        extra_outbounds: hub_extra,
        extra_rules: hub_rules,
        direct_domains: req.direct_domains.clone(),
        lan_port: if req.lan_share && req.lan_port > 1024 { Some(req.lan_port) } else { None },
    };
    let xcfg = data.join("xray.json");
    std::fs::write(&xcfg, serde_json::to_string_pretty(&xray_config(&upstreams, &hub)).unwrap()).map_err(|e| e.to_string())?;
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
        std::fs::write(&scfg, serde_json::to_string_pretty(&singbox_config(&req.bypass_apps, req.block_quic)).unwrap()).map_err(|e| e.to_string())?;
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
/// Kill switch: point the system proxy at a dead port (9) so proxy-aware apps stop leaking.
/// Turning it off only clears our own blackhole, never a proxy the user or the tunnel set.
fn block_proxy(on: bool) {
    if on {
        win::set_proxy(true, 9)
    } else {
        win::clear_stale_proxy(9)
    }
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

// ───────────────────────── tools for the UI ─────────────────────────

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct HttpReq {
    method: String,
    url: String,
    headers: Vec<(String, String)>,
    body: Option<String>,
    /// Dial this IP instead of resolving the host (TLS still uses the URL's host).
    resolve: Option<String>,
    /// Go through the running tunnel when it is up.
    proxy: bool,
    timeout: u64,
    /// "record" / "tcp": when no tunnel is up, reach the host through the loopback relay that
    /// splits the TLS ClientHello (MozillaReach on Android). Mozilla hosts only.
    split: String,
    /// Return 3xx responses instead of following them.
    no_redirect: bool,
}

// ───── Mozilla reach: loopback CONNECT relay that splits the first TLS ClientHello ─────

const REACH_DOMAINS: &[&str] = &["firefox.com", "mozilla.org", "mozilla.net", "mozilla.com", "fastly-masque.net", "mozaws.net"];

fn reach_allowed(host: &str) -> bool {
    let h = host.trim_end_matches('.').to_ascii_lowercase();
    REACH_DOMAINS.iter().any(|d| h == *d || h.ends_with(&format!(".{d}")))
}

/// Loopback port of the relay for `mode` ("record" or "tcp"), started on first use.
fn reach_port(mode: &str) -> Option<u16> {
    static PORTS: Mutex<Vec<(String, u16)>> = Mutex::new(Vec::new());
    let mut ports = PORTS.lock().ok()?;
    if let Some((_, p)) = ports.iter().find(|(m, _)| m == mode) {
        return Some(*p);
    }
    let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).ok()?;
    let port = listener.local_addr().ok()?.port();
    let m = mode.to_string();
    std::thread::spawn(move || {
        for conn in listener.incoming().flatten() {
            let m = m.clone();
            std::thread::spawn(move || {
                let _ = reach_conn(conn, &m);
            });
        }
    });
    ports.push((mode.to_string(), port));
    Some(port)
}

fn reach_conn(mut client: TcpStream, mode: &str) -> std::io::Result<()> {
    use std::net::ToSocketAddrs;
    client.set_read_timeout(Some(Duration::from_secs(20)))?;
    let mut head: Vec<u8> = Vec::with_capacity(512);
    let mut byte = [0u8; 1];
    while !head.ends_with(b"\r\n\r\n") {
        if head.len() > 8192 || client.read(&mut byte)? == 0 {
            return Ok(());
        }
        head.push(byte[0]);
    }
    let text = String::from_utf8_lossy(&head).to_string();
    let target = text.split_whitespace().nth(1).unwrap_or("").to_string();
    let (host, port) = match target.rsplit_once(':') {
        Some((h, p)) => (h.trim_matches(|c| c == '[' || c == ']').to_string(), p.parse::<u16>().unwrap_or(443)),
        None => (target.clone(), 443),
    };
    if !text.starts_with("CONNECT ") || !reach_allowed(&host) {
        client.write_all(b"HTTP/1.1 403 Forbidden\r\n\r\n")?;
        return Ok(());
    }
    let mut upstream: Option<TcpStream> = None;
    for addr in (host.as_str(), port).to_socket_addrs()? {
        if let Ok(st) = TcpStream::connect_timeout(&addr, Duration::from_secs(10)) {
            upstream = Some(st);
            break;
        }
    }
    let Some(mut up) = upstream else {
        client.write_all(b"HTTP/1.1 502 Bad Gateway\r\n\r\n")?;
        return Ok(());
    };
    client.write_all(b"HTTP/1.1 200 Connection established\r\n\r\n")?;
    let mut hdr = [0u8; 5];
    client.read_exact(&mut hdr)?;
    let len = u16::from_be_bytes([hdr[3], hdr[4]]) as usize;
    let mut payload = vec![0u8; len];
    client.read_exact(&mut payload)?;
    up.set_nodelay(true)?;
    if hdr[0] == 0x16 && mode == "record" {
        // One handshake message carried by many small TLS records.
        let mut out = Vec::with_capacity(payload.len() + 64);
        for chunk in payload.chunks(64) {
            out.extend_from_slice(&[0x16, hdr[1], hdr[2]]);
            out.extend_from_slice(&(chunk.len() as u16).to_be_bytes());
            out.extend_from_slice(chunk);
        }
        up.write_all(&out)?;
    } else if hdr[0] == 0x16 {
        // Same record, sent as many small TCP segments with a short pause between them.
        let mut all = hdr.to_vec();
        all.extend_from_slice(&payload);
        for chunk in all.chunks(40) {
            up.write_all(chunk)?;
            up.flush()?;
            std::thread::sleep(Duration::from_millis(2));
        }
    } else {
        up.write_all(&hdr)?;
        up.write_all(&payload)?;
    }
    client.set_read_timeout(None)?;
    up.set_read_timeout(Some(Duration::from_secs(300)))?;
    let mut c2 = client.try_clone()?;
    let mut u2 = up.try_clone()?;
    let back = std::thread::spawn(move || {
        let _ = std::io::copy(&mut u2, &mut c2);
        let _ = c2.shutdown(std::net::Shutdown::Write);
    });
    let _ = std::io::copy(&mut client, &mut up);
    let _ = up.shutdown(std::net::Shutdown::Write);
    let _ = back.join();
    Ok(())
}

/// Generic HTTPS client for the account APIs (Cloudflare WARP, Windscribe, Speedtest…).
#[tauri::command]
async fn http_request(req: HttpReq) -> Result<Value, String> {
    if !(req.url.starts_with("https://") || req.url.starts_with("http://")) {
        return Err("BAD_URL".into());
    }
    tauri::async_runtime::spawn_blocking(move || http_blocking(req)).await.map_err(|e| e.to_string())?
}

fn http_blocking(req: HttpReq) -> Result<Value, String> {
        let secs = if req.timeout == 0 { 20 } else { req.timeout.min(120) };
        let mut b = ureq::AgentBuilder::new().timeout(Duration::from_secs(secs)).user_agent("SabiPing/1.0");
        if let Some(ip) = req.resolve.clone().filter(|s| !s.is_empty()) {
            b = b.resolver(move |addr: &str| -> std::io::Result<Vec<SocketAddr>> {
                let port = addr.rsplit(':').next().and_then(|p| p.parse::<u16>().ok()).unwrap_or(443);
                let ip: std::net::IpAddr = ip.parse().map_err(|_| std::io::Error::new(std::io::ErrorKind::Other, "bad ip"))?;
                Ok(vec![SocketAddr::new(ip, port)])
            });
        }
        if req.no_redirect {
            b = b.redirects(0);
        }
        let via_tunnel = req.proxy && port_open(SOCKS_PORT);
        if via_tunnel {
            if let Ok(p) = ureq::Proxy::new(format!("socks5://127.0.0.1:{SOCKS_PORT}")) {
                b = b.proxy(p);
            }
        } else if req.split == "record" || req.split == "tcp" {
            let host = req.url.split("://").nth(1).unwrap_or("").split(|c: char| c == '/' || c == '?' || c == ':').next().unwrap_or("").to_string();
            if !reach_allowed(&host) {
                return Err("SPLIT_HOST".to_string());
            }
            let port = reach_port(&req.split).ok_or_else(|| "SPLIT_RELAY".to_string())?;
            if let Ok(p) = ureq::Proxy::new(format!("http://127.0.0.1:{port}")) {
                b = b.proxy(p);
            }
        }
        let agent = b.build();
        let method = if req.method.is_empty() { "GET".to_string() } else { req.method.to_uppercase() };
        let mut r = agent.request(&method, &req.url);
        for (k, v) in &req.headers {
            r = r.set(k, v);
        }
        let resp = match &req.body {
            Some(body) => r.send_string(body),
            None => r.call(),
        };
        let resp = match resp {
            Ok(x) => x,
            Err(ureq::Error::Status(_, x)) => x,
            Err(e) => return Err(e.to_string()),
        };
        let status = resp.status();
        let mut headers = serde_json::Map::new();
        for name in resp.headers_names() {
            let vals: Vec<Value> = resp.all(&name).into_iter().map(|v| Value::String(v.to_string())).collect();
            headers.insert(name.to_ascii_lowercase(), Value::Array(vals));
        }
        let mut body = String::new();
        resp.into_reader().take(8 * 1024 * 1024).read_to_string(&mut body).map_err(|e| e.to_string())?;
        Ok(json!({"status": status, "body": body, "headers": headers, "via": if via_tunnel { "tunnel" } else if req.split.is_empty() { "direct" } else { req.split.as_str() }}))
}

// ───── Firefox sign-in in Mozilla's own page (port of FoxySignInScreen.kt) ─────

const FX_LOGIN_URL: &str = "https://accounts.firefox.com/?context=fx_desktop_v3&service=sync&action=email";
const FX_WEB_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:159.0) Gecko/20100101 Firefox/159.0";
const FX_HOOK_JS: &str = r#"(function(){
  if (window.__sabiFx) return; window.__sabiFx = 1;
  var h = location.hostname;
  if (h !== 'accounts.firefox.com' && !/\.firefox\.com$/.test(h)) return;
  try { var r = document.documentElement; r.setAttribute('data-theme','light'); r.style.colorScheme = 'light'; } catch (e) {}
  var go = function (p, q) { location.href = 'https://sabiping.fxlogin.invalid/' + p + '?' + q; };
  var reply = function (id, mid, cmd, data) {
    var d = { id: id, message: { messageId: mid, command: cmd, data: data } };
    window.dispatchEvent(new CustomEvent('WebChannelMessageToContent', { detail: d }));
    document.dispatchEvent(new CustomEvent('WebChannelMessageToContent', { detail: d }));
  };
  var last = '';
  var on = function (e) {
    var d = e.detail;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
    if (!d || !d.message) return;
    var id = d.id || 'account_updates', m = d.message, c = m.command, data = m.data || {}, mid = m.messageId;
    if (c === 'fxaccounts:fxa_status') { reply(id, mid, c, { capabilities: {}, signedInUser: null }); return; }
    if (c === 'fxaccounts:can_link_account') { reply(id, mid, c, { ok: true }); return; }
    if (c === 'fxaccounts:login' || c === 'fxaccounts:oauth_login') {
      if (mid) reply(id, mid, c, { ok: true });
      var t = String(data.sessionToken || data.token || '').trim().toLowerCase();
      if (/^[0-9a-f]{64}$/.test(t) && t !== last) {
        last = t;
        setTimeout(function () { go('done', 'token=' + t + '&email=' + encodeURIComponent(data.email || '')); }, 80);
      }
      return;
    }
    if (mid) reply(id, mid, c, { ok: true });
  };
  window.addEventListener('WebChannelMessageToChrome', on);
  document.addEventListener('WebChannelMessageToChrome', on);
  setTimeout(function () { if (/client challenge/i.test(document.title || '')) go('stuck', 'x=1'); }, 12000);
})();"#;

/// Opens accounts.firefox.com in an app window with the WebChannel hook. The page hands the
/// session token over by navigating to https://sabiping.fxlogin.invalid/done?token=..., which
/// is intercepted here and emitted to the main window as `fx-session`. The window has no IPC.
#[tauri::command]
async fn fx_web_login(app: AppHandle, mode: String, firefox_ua: bool) -> Result<String, String> {
    use tauri::{Emitter, WebviewUrl, WebviewWindowBuilder};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    for (label, w) in app.webview_windows() {
        if label.starts_with("fxlogin") {
            let _ = w.destroy();
        }
    }
    let label = format!("fxlogin{}", SEQ.fetch_add(1, Ordering::SeqCst));
    let url = FX_LOGIN_URL.parse::<tauri::Url>().map_err(|e| e.to_string())?;
    let split = mode == "record" || mode == "tcp";
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join(format!("fxlogin-{}-{}", if split { mode.as_str() } else { "direct" }, if firefox_ua { "fx" } else { "std" }));
    let h = app.clone();
    let lab = label.clone();
    let mut b = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(url))
        .title("ورود به حساب فایرفاکس — SABI PING")
        .inner_size(480.0, 720.0)
        .initialization_script(FX_HOOK_JS)
        .data_directory(dir)
        .on_navigation(move |u| {
            if u.host_str() == Some("sabiping.fxlogin.invalid") {
                let mut token = String::new();
                let mut email = String::new();
                for (k, v) in u.query_pairs() {
                    if k == "token" {
                        token = v.into_owned();
                    } else if k == "email" {
                        email = v.into_owned();
                    }
                }
                let _ = h.emit("fx-session", json!({"label": lab, "path": u.path(), "token": token, "email": email}));
                return false;
            }
            true
        });
    if firefox_ua {
        b = b.user_agent(FX_WEB_UA);
    }
    if split {
        let port = reach_port(&mode).ok_or_else(|| "SPLIT_RELAY".to_string())?;
        let p = format!("http://127.0.0.1:{port}").parse::<tauri::Url>().map_err(|e| e.to_string())?;
        b = b.proxy_url(p);
    }
    let w = b.build().map_err(|e| e.to_string())?;
    let h2 = app.clone();
    let lab2 = label.clone();
    w.on_window_event(move |e| {
        if let tauri::WindowEvent::Destroyed = e {
            let _ = h2.emit("fx-closed", lab2.clone());
        }
    });
    let _ = w.set_focus();
    Ok(label)
}

#[tauri::command]
async fn fx_web_login_close(app: AppHandle) {
    for (label, w) in app.webview_windows() {
        if label.starts_with("fxlogin") {
            let _ = w.close();
        }
    }
}

/// Fresh WireGuard (curve25519) key pair, base64.
#[tauri::command]
fn wg_keypair() -> Value {
    use base64::Engine;
    let secret = x25519_dalek::StaticSecret::random_from_rng(rand_core::OsRng);
    let public = x25519_dalek::PublicKey::from(&secret);
    let e = base64::engine::general_purpose::STANDARD;
    json!({"privateKey": e.encode(secret.to_bytes()), "publicKey": e.encode(public.as_bytes())})
}

/// Public key of an existing WireGuard private key (for imported .conf files).
#[tauri::command]
fn wg_public(private_key: String) -> Result<String, String> {
    use base64::Engine;
    let e = base64::engine::general_purpose::STANDARD;
    let raw = e.decode(private_key.trim()).map_err(|_| "BAD_KEY".to_string())?;
    let arr: [u8; 32] = raw.try_into().map_err(|_| "BAD_KEY".to_string())?;
    let secret = x25519_dalek::StaticSecret::from(arr);
    Ok(e.encode(x25519_dalek::PublicKey::from(&secret).as_bytes()))
}

#[tauri::command]
fn md5_hex(text: String) -> String {
    format!("{:x}", md5::compute(text.as_bytes()))
}

/// TCP connect latency to many `ip:port` targets at once (clean-IP scanner, server ping).
#[tauri::command]
async fn tcp_ping(targets: Vec<String>, timeout_ms: u64) -> Vec<Option<u32>> {
    let timeout = Duration::from_millis(timeout_ms.clamp(200, 10_000));
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = vec![];
        for chunk in targets.chunks(64) {
            let handles: Vec<_> = chunk
                .iter()
                .cloned()
                .map(|t| {
                    std::thread::spawn(move || {
                        let addr: SocketAddr = t.parse().ok()?;
                        let t0 = Instant::now();
                        TcpStream::connect_timeout(&addr, timeout).ok()?;
                        Some(t0.elapsed().as_millis().max(1) as u32)
                    })
                })
                .collect();
            out.extend(handles.into_iter().map(|h| h.join().ok().flatten()));
        }
        out
    })
    .await
    .unwrap_or_default()
}

fn dns_latency(server: &str, timeout: Duration) -> Option<u32> {
    let ip: std::net::IpAddr = server.trim().parse().ok()?;
    let sock = std::net::UdpSocket::bind(if ip.is_ipv4() { "0.0.0.0:0" } else { "[::]:0" }).ok()?;
    sock.set_read_timeout(Some(timeout)).ok()?;
    let id = (now_nanos() & 0xffff) as u16;
    let mut q = vec![(id >> 8) as u8, id as u8, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    for label in "www.google.com".split('.') {
        q.push(label.len() as u8);
        q.extend_from_slice(label.as_bytes());
    }
    q.extend_from_slice(&[0, 0, 1, 0, 1]);
    let t0 = Instant::now();
    sock.send_to(&q, SocketAddr::new(ip, 53)).ok()?;
    let mut buf = [0u8; 1500];
    loop {
        let (n, _) = sock.recv_from(&mut buf).ok()?;
        if n >= 4 && buf[0] == q[0] && buf[1] == q[1] {
            return Some(t0.elapsed().as_millis().max(1) as u32);
        }
        if t0.elapsed() > timeout {
            return None;
        }
    }
}

fn now_nanos() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)
}

/// Game DNS: real DNS round-trip time of each resolver (best of three).
#[tauri::command]
async fn dns_bench(servers: Vec<String>) -> Vec<Option<u32>> {
    tauri::async_runtime::spawn_blocking(move || {
        let handles: Vec<_> = servers
            .into_iter()
            .map(|s| {
                std::thread::spawn(move || (0..3).filter_map(|_| dns_latency(&s, Duration::from_millis(1500))).min())
            })
            .collect();
        handles.into_iter().map(|h| h.join().ok().flatten()).collect()
    })
    .await
    .unwrap_or_default()
}

fn powershell(script: &str) -> Result<String, String> {
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]);
    #[cfg(windows)]
    cmd.creation_flags(NO_WINDOW);
    let out = cmd.output().map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).chars().take(300).collect())
    }
}

/// Set (or reset, with an empty list) the DNS servers of every active adapter. Needs admin.
#[tauri::command]
async fn set_dns(servers: Vec<String>) -> Result<(), String> {
    if !win::is_admin() {
        return Err("NEED_ADMIN".into());
    }
    let mut ips = vec![];
    for s in &servers {
        let ip: std::net::IpAddr = s.trim().parse().map_err(|_| "BAD_DNS".to_string())?;
        ips.push(format!("'{ip}'"));
    }
    let script = if ips.is_empty() {
        "Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object { Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses }; Clear-DnsClientCache".to_string()
    } else {
        format!(
            "Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object {{ Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ServerAddresses @({}) }}; Clear-DnsClientCache",
            ips.join(",")
        )
    };
    tauri::async_runtime::spawn_blocking(move || powershell(&script).map(|_| ())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn list_processes() -> Vec<String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut cmd = Command::new("tasklist");
        cmd.args(["/fo", "csv", "/nh"]);
        #[cfg(windows)]
        cmd.creation_flags(NO_WINDOW);
        let Ok(out) = cmd.output() else { return vec![] };
        let text = String::from_utf8_lossy(&out.stdout).to_string();
        let mut names: Vec<String> = text
            .lines()
            .filter_map(|l| l.split("\",\"").next().map(|s| s.trim_matches('"').to_string()))
            .filter(|n| n.to_lowercase().ends_with(".exe"))
            .collect();
        names.sort_by_key(|n| n.to_lowercase());
        names.dedup_by(|a, b| a.eq_ignore_ascii_case(b.as_str()));
        names
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn clipboard_read() -> String {
    tauri::async_runtime::spawn_blocking(|| powershell("[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-Clipboard -Raw").unwrap_or_default())
        .await
        .unwrap_or_default()
}

/// Save a text file (log, report, configs) to the user's Downloads folder and show it.
#[tauri::command]
fn save_text(name: String, content: String) -> Result<String, String> {
    let safe: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || "-_. ".contains(*c)).collect();
    let safe = if safe.trim().is_empty() { "sabi-ping.txt".to_string() } else { safe };
    let base = std::env::var("USERPROFILE").map(PathBuf::from).unwrap_or_else(|_| std::env::temp_dir());
    let dir = if base.join("Downloads").exists() { base.join("Downloads") } else { base };
    let path = dir.join(safe);
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    let mut cmd = Command::new("explorer");
    cmd.arg(format!("/select,{}", path.display()));
    let _ = cmd.spawn();
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn qr_svg(text: String) -> Result<String, String> {
    use qrcode::render::svg;
    let code = qrcode::QrCode::with_error_correction_level(text.as_bytes(), qrcode::EcLevel::L).map_err(|e| e.to_string())?;
    Ok(code
        .render::<svg::Color>()
        .min_dimensions(260, 260)
        .dark_color(svg::Color("#111111"))
        .light_color(svg::Color("#ffffff"))
        .quiet_zone(true)
        .build())
}

fn decode_qr(bytes: &[u8]) -> Result<Vec<String>, String> {
    let img = image::load_from_memory(bytes).map_err(|e| e.to_string())?.to_luma8();
    let (w, h) = img.dimensions();
    let mut prep = rqrr::PreparedImage::prepare_from_greyscale(w as usize, h as usize, |x, y| img.get_pixel(x as u32, y as u32).0[0]);
    let mut out = vec![];
    for g in prep.detect_grids() {
        if let Ok((_, content)) = g.decode() {
            out.push(content);
        }
    }
    Ok(out)
}

/// Read QR codes from an image file the user picked (base64 of its bytes).
#[tauri::command]
async fn qr_decode(b64: String) -> Result<Vec<String>, String> {
    use base64::Engine;
    let raw = base64::engine::general_purpose::STANDARD.decode(b64.trim()).map_err(|_| "BAD_IMAGE".to_string())?;
    tauri::async_runtime::spawn_blocking(move || decode_qr(&raw)).await.map_err(|e| e.to_string())?
}

/// Read QR codes visible anywhere on screen (a screenshot of all monitors).
#[tauri::command]
async fn qr_scan_screen(app: AppHandle) -> Result<Vec<String>, String> {
    let path = data_dir(&app).join("screen.png");
    let p = path.to_string_lossy().replace('\'', "''");
    tauri::async_runtime::spawn_blocking(move || {
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Left,$b.Top,0,0,$bmp.Size); $bmp.Save('{p}',[System.Drawing.Imaging.ImageFormat]::Png)"
        );
        powershell(&script)?;
        let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
        let _ = std::fs::remove_file(&path);
        decode_qr(&bytes)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn lan_ip() -> Option<String> {
    let s = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("8.8.8.8:80").ok()?;
    Some(s.local_addr().ok()?.ip().to_string())
}

#[tauri::command]
fn set_autostart(on: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        let (k, _) = RegKey::predef(HKEY_CURRENT_USER)
            .create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")
            .map_err(|e| e.to_string())?;
        if on {
            let exe = clean_path(std::env::current_exe().map_err(|e| e.to_string())?);
            k.set_value("SABI PING", &format!("\"{}\" --autostart", exe.display())).map_err(|e| e.to_string())?;
        } else {
            let _ = k.delete_value("SABI PING");
        }
    }
    let _ = on;
    Ok(())
}

#[tauri::command]
fn get_autostart() -> bool {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        if let Ok(k) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run") {
            return k.get_value::<String, _>("SABI PING").is_ok();
        }
    }
    false
}

#[tauri::command]
fn launched_at_startup() -> bool {
    std::env::args().any(|a| a == "--autostart")
}

// ───────────────────────────── Geph ─────────────────────────────

fn rpc_call(port: u16, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_secs(3)).map_err(|e| e.to_string())?;
    s.set_read_timeout(Some(timeout)).map_err(|e| e.to_string())?;
    let req = json!({"jsonrpc": "2.0", "method": method, "params": params, "id": 1});
    s.write_all(format!("{req}\n").as_bytes()).map_err(|e| e.to_string())?;
    let mut line = String::new();
    BufReader::new(s).read_line(&mut line).map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_str(line.trim()).map_err(|e| e.to_string())?;
    if let Some(err) = v.get("error") {
        if !err.is_null() {
            return Err(err["message"].as_str().unwrap_or("error").to_string());
        }
    }
    Ok(v.get("result").cloned().unwrap_or(Value::Null))
}

/// JSON-RPC to Geph's control port: the running engine, or the sign-up daemon.
#[tauri::command]
async fn geph_rpc(daemon: bool, method: String, params: Value, timeout_ms: u64) -> Result<Value, String> {
    let port = if daemon { GEPH_REG_PORT } else { GEPH_CTRL_PORT };
    let timeout = Duration::from_millis(timeout_ms.clamp(1000, 60_000));
    tauri::async_runtime::spawn_blocking(move || rpc_call(port, &method, params, timeout)).await.map_err(|e| e.to_string())?
}

fn aux_kill(state: &AppState, tag: &str) {
    let mut a = state.aux.lock().unwrap();
    for (t, c) in a.iter_mut() {
        if t == tag {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
    a.retain(|(t, _)| t != tag);
}

/// A dry-run Geph used only to sign up / sign in (free account puzzle, account code).
#[tauri::command]
async fn geph_daemon(app: AppHandle, config: Value) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        aux_kill(&state, "geph-reg");
        let engines = engines_dir(&app);
        let data = data_dir(&app);
        let gdata = data.join("geph");
        let _ = std::fs::create_dir_all(&gdata);
        let mut cfg = config;
        cfg["socks5_listen"] = Value::Null;
        cfg["control_listen"] = json!(format!("127.0.0.1:{GEPH_REG_PORT}"));
        cfg["control_listen_unix"] = Value::Null;
        cfg["dry_run"] = json!(true);
        cfg["cache"] = json!(gdata.join("reg-cache.db").to_string_lossy());
        let path = data.join("geph-reg.json");
        std::fs::write(&path, serde_json::to_string_pretty(&cfg).unwrap()).map_err(|e| e.to_string())?;
        let exe = engines.join("geph").join(exe_name("geph5-client"));
        let mut child = spawn(&state, "geph", &exe, &["--config".into(), path.to_string_lossy().into()], &gdata)?;
        let t = Instant::now();
        while !port_open(GEPH_REG_PORT) {
            if let Ok(Some(_)) = child.try_wait() {
                return Err("ENGINE_EXITED:geph".into());
            }
            if t.elapsed() > Duration::from_secs(25) {
                let _ = child.kill();
                return Err("TIMEOUT:geph".into());
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        state.aux.lock().unwrap().push(("geph-reg".into(), child));
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn aux_stop(app: AppHandle, tag: String) {
    aux_kill(&app.state::<AppState>(), &tag);
}

#[tauri::command]
fn engine_present(app: AppHandle, name: String) -> bool {
    let e = engines_dir(&app);
    match name.as_str() {
        "geph" => e.join("geph").join(exe_name("geph5-client")).exists(),
        "tor" => e.join("tor").join("tor").join(exe_name("tor")).exists(),
        "psiphon" => e.join("psiphon").join(exe_name("psiphon-tunnel-core")).exists(),
        "sing-box" => e.join(exe_name("sing-box")).exists(),
        _ => e.join(exe_name("xray")).exists(),
    }
}

// ───────────────────────────── speed test ─────────────────────────────

#[derive(Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SpeedState {
    phase: String,
    mbps: f64,
    progress: f64,
    ping: Option<u32>,
    jitter: Option<u32>,
    down: Option<f64>,
    up: Option<f64>,
    error: Option<String>,
    via_tunnel: bool,
    run: u64,
}

fn speed_agent(timeout: u64) -> (ureq::Agent, bool) {
    let mut b = ureq::AgentBuilder::new().timeout(Duration::from_secs(timeout)).user_agent("Mozilla/5.0 SabiPing/1.0");
    let mut via = false;
    if port_open(SOCKS_PORT) {
        if let Ok(p) = ureq::Proxy::new(format!("socks5://127.0.0.1:{SOCKS_PORT}")) {
            b = b.proxy(p);
            via = true;
        }
    }
    (b.build(), via)
}

fn nonce(u: &str) -> String {
    u.replace("%s", &format!("{}", now_nanos() % 1_000_000_000_000))
}

/// Measured latency of one HTTP GET (server discovery).
#[tauri::command]
async fn speed_probe(url: String) -> Option<u32> {
    tauri::async_runtime::spawn_blocking(move || {
        let (agent, _) = speed_agent(6);
        let t0 = Instant::now();
        let r = agent.get(&nonce(&url)).call().ok()?;
        let _ = r.into_string();
        Some(t0.elapsed().as_millis().max(1) as u32)
    })
    .await
    .ok()
    .flatten()
}

struct UploadBody {
    left: usize,
    bytes: Arc<AtomicU64>,
    stop: Arc<AtomicBool>,
}
impl Read for UploadBody {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        if self.left == 0 || self.stop.load(Ordering::Relaxed) {
            return Ok(0);
        }
        let n = buf.len().min(self.left).min(64 * 1024);
        for (i, b) in buf[..n].iter_mut().enumerate() {
            *b = (i % 251) as u8;
        }
        self.left -= n;
        self.bytes.fetch_add(n as u64, Ordering::Relaxed);
        Ok(n)
    }
}

fn speed_current(sp: &Arc<Mutex<SpeedState>>, run: u64) -> bool {
    sp.lock().unwrap().run == run
}

fn measure(sp: &Arc<Mutex<SpeedState>>, run: u64, agent: &ureq::Agent, download: bool, url: &str, ms: u64) -> f64 {
    let bytes = Arc::new(AtomicU64::new(0));
    let stop = Arc::new(AtomicBool::new(false));
    for _ in 0..4 {
        let (bytes, stop, agent, url) = (bytes.clone(), stop.clone(), agent.clone(), url.to_string());
        std::thread::spawn(move || {
            while !stop.load(Ordering::Relaxed) {
                if download {
                    match agent.get(&nonce(&url)).call() {
                        Ok(r) => {
                            let mut rd = r.into_reader();
                            let mut buf = vec![0u8; 64 * 1024];
                            while !stop.load(Ordering::Relaxed) {
                                match rd.read(&mut buf) {
                                    Ok(0) | Err(_) => break,
                                    Ok(n) => {
                                        bytes.fetch_add(n as u64, Ordering::Relaxed);
                                    }
                                }
                            }
                        }
                        Err(_) => std::thread::sleep(Duration::from_millis(300)),
                    }
                } else {
                    let body = UploadBody { left: 8 * 1024 * 1024, bytes: bytes.clone(), stop: stop.clone() };
                    if agent.post(&nonce(&url)).set("Content-Type", "application/octet-stream").send(body).is_err() {
                        std::thread::sleep(Duration::from_millis(300));
                    }
                }
            }
        });
    }
    let start = Instant::now();
    let warm = Duration::from_millis(2000);
    let total = warm + Duration::from_millis(ms);
    let mut base: Option<(Duration, u64)> = None;
    let mut mbps = 0.0;
    while start.elapsed() < total {
        std::thread::sleep(Duration::from_millis(100));
        if !speed_current(sp, run) {
            break;
        }
        let now = start.elapsed();
        let b = bytes.load(Ordering::Relaxed);
        if now >= warm {
            let (t0, b0) = *base.get_or_insert((now, b));
            let dt = (now - t0).as_secs_f64();
            if dt > 0.3 {
                mbps = (b - b0) as f64 * 8.0 / dt / 1e6;
            }
        } else if now.as_secs_f64() > 0.3 {
            mbps = b as f64 * 8.0 / now.as_secs_f64() / 1e6;
        }
        let mut s = sp.lock().unwrap();
        s.mbps = mbps;
        s.progress = (now.as_secs_f64() / total.as_secs_f64()).min(1.0);
    }
    stop.store(true, Ordering::Relaxed);
    mbps
}

fn speed_job(sp: Arc<Mutex<SpeedState>>, run: u64, ping_url: String, down_url: String, up_url: String) {
    let (agent, via) = speed_agent(15);
    sp.lock().unwrap().via_tunnel = via;
    let mut samples = vec![];
    for _ in 0..7 {
        if !speed_current(&sp, run) {
            return;
        }
        let t0 = Instant::now();
        if let Ok(r) = agent.get(&nonce(&ping_url)).call() {
            let _ = r.into_string();
            samples.push(t0.elapsed().as_millis().max(1) as u32);
        }
    }
    if samples.len() > 1 {
        samples.remove(0); // first request carries the TLS handshake
    }
    if samples.is_empty() {
        let mut s = sp.lock().unwrap();
        if s.run == run {
            s.phase = "error".into();
            s.error = Some("PING_FAILED".into());
        }
        return;
    }
    let ping = *samples.iter().min().unwrap();
    let jitter = if samples.len() > 1 {
        (samples.windows(2).map(|w| (w[0] as i64 - w[1] as i64).unsigned_abs()).sum::<u64>() / (samples.len() as u64 - 1)) as u32
    } else {
        0
    };
    {
        let mut s = sp.lock().unwrap();
        if s.run != run {
            return;
        }
        s.ping = Some(ping);
        s.jitter = Some(jitter);
        s.phase = "download".into();
    }
    let down = measure(&sp, run, &agent, true, &down_url, 10_000);
    {
        let mut s = sp.lock().unwrap();
        if s.run != run {
            return;
        }
        s.down = Some(down);
        s.phase = "upload".into();
        s.mbps = 0.0;
    }
    let up = measure(&sp, run, &agent, false, &up_url, 9_000);
    let mut s = sp.lock().unwrap();
    if s.run == run {
        s.up = Some(up);
        s.phase = "done".into();
        s.mbps = 0.0;
        s.progress = 1.0;
    }
}

#[tauri::command]
fn speed_start(app: AppHandle, ping_url: String, down_url: String, up_url: String) {
    let sp = app.state::<AppState>().speed.clone();
    let run = {
        let mut s = sp.lock().unwrap();
        let r = s.run + 1;
        *s = SpeedState { phase: "ping".into(), run: r, ..Default::default() };
        r
    };
    std::thread::spawn(move || speed_job(sp, run, ping_url, down_url, up_url));
}

#[tauri::command]
fn speed_status(app: AppHandle) -> SpeedState {
    app.state::<AppState>().speed.lock().unwrap().clone()
}

#[tauri::command]
fn speed_cancel(app: AppHandle) {
    let sp = app.state::<AppState>().speed.clone();
    let mut s = sp.lock().unwrap();
    let r = s.run + 1;
    *s = SpeedState { phase: "idle".into(), run: r, ..Default::default() };
}


/// `sabi-ping --dump-configs <dir> <outbounds.json>` writes the generated engine
/// configs so CI can validate them with the real `xray -test` / `sing-box check`.
fn dump_configs(dir: &str, outbounds: &str) -> std::io::Result<()> {
    let dir = PathBuf::from(dir);
    std::fs::create_dir_all(&dir)?;
    let ups: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(outbounds)?).unwrap_or_default();
    let n = ups.len().min(30);
    let w = |name: &str, v: &Value| std::fs::write(dir.join(name), serde_json::to_string_pretty(v).unwrap());
    let iran = HubOpts { bypass_iran: true, direct_domains: vec!["example.com".into()], lan_port: Some(10900), ..Default::default() };
    w("xray-balancer.json", &xray_config(&ups[..n], &iran))?;
    if n > 0 {
        w("xray-single.json", &xray_config(&ups[..1], &HubOpts::default()))?;
    }
    let tor = vec![json!({"protocol": "socks", "settings": {"servers": [{"address": "127.0.0.1", "port": TOR_PORT}]}})];
    w("xray-tor.json", &xray_config(&tor, &iran))?;
    // Direct: all four fragment presets behind the balancer, plus UDP noise.
    let noise = HubOpts {
        bypass_iran: true,
        extra_outbounds: vec![udp_noise_outbound()],
        extra_rules: vec![json!({"type": "field", "network": "udp", "outboundTag": "direct-udp-noise"})],
        ..Default::default()
    };
    w("xray-direct.json", &xray_config(&direct_upstreams("auto"), &noise))?;
    w("xray-direct-one.json", &xray_config(&direct_upstreams("record-small"), &HubOpts::default()))?;
    // Firefox VPN (same shape as ui/js/firefox.js fxOutbound): HTTPS proxy to Mozilla's edge, H2 and H1.1, plain and split ClientHello.
    let fx = |alpn: Value, mask: Option<Value>| {
        let mut ss = json!({"network": "tcp", "security": "tls", "tlsSettings": {"serverName": "p.m1.fastly-masque.net", "alpn": alpn, "fingerprint": "firefox"}});
        if let Some(m) = mask {
            ss["finalmask"] = json!({"tcp": [m]});
        }
        json!({"protocol": "http", "settings": {"servers": [{"address": "p.m1.fastly-masque.net", "port": 2499}], "headers": {"Proxy-Authorization": "Bearer selftest", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:159.0) Gecko/20100101 Firefox/159.0"}}, "streamSettings": ss})
    };
    let rec = json!({"type": "fragment", "settings": {"packets": "tlshello", "lengths": ["48-128"], "delays": ["0"], "maxSplit": "6"}});
    let tcp = json!({"type": "fragment", "settings": {"packets": "1-1", "lengths": ["32-64"], "delays": ["1-2"], "maxSplit": "6"}});
    let fxs = vec![fx(json!(["h2", "http/1.1"]), None), fx(json!(["http/1.1"]), Some(rec)), fx(json!(["h2", "http/1.1"]), Some(tcp))];
    w("xray-firefox.json", &xray_config(&fxs, &iran))?;
    w("xray-firefox-one.json", &xray_config(&fxs[..1], &HubOpts::default()))?;
    // WireGuard (WARP / Windscribe shape) with and without junk packets, and the Psiphon pre-hop.
    let kp = wg_keypair();
    let peer = wg_keypair();
    let spec = WgSpec {
        private_key: kp["privateKey"].as_str().unwrap_or_default().to_string(),
        addresses: vec!["172.16.0.2/32".into(), "2606:4700:110:8a36::1/128".into()],
        peer_public_key: peer["publicKey"].as_str().unwrap_or_default().to_string(),
        endpoint: "162.159.192.1:2408".into(),
        reserved: vec![1, 2, 3],
        mtu: 1280,
        ..Default::default()
    };
    let (o, x) = wg_outbound(&spec);
    w("xray-wg.json", &xray_config(&[o], &HubOpts { bypass_iran: true, extra_outbounds: x, ..Default::default() }))?;
    let junk = WgSpec { junk: true, preshared_key: peer["privateKey"].as_str().unwrap_or_default().to_string(), ..spec };
    let (o, x) = wg_outbound(&junk);
    w("xray-wg-junk.json", &xray_config(&[o.clone()], &HubOpts { extra_outbounds: x.clone(), ..Default::default() }))?;
    w("xray-pre-chain.json", &chain_config(PRE_PORT, o, x))?;
    w("xray-test.json", &test_config(&ups[..ups.len().min(120)], 0))?;
    w("sing-box.json", &singbox_config(&["chrome.exe".to_string()], true))?;
    Ok(())
}

/// `sabi-ping --reach-test <out.txt>`: CI check that Mozilla's control plane answers directly and
/// through both ClientHello-splitting relays (informational).
fn reach_test(out: &str) -> std::io::Result<()> {
    let mut lines = vec![];
    let login = r#"{"email":"sabi-ping-ci-probe@example.com","authPW":"0000000000000000000000000000000000000000000000000000000000000000","reason":"signin","verificationMethod":"email-otp","service":"sync"}"#;
    let vpn_ua = "MozillaVPN/2.24.0 (sys:windows 10.0)";
    let ff_ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:159.0) Gecko/20100101 Firefox/159.0";
    let probes: [(&str, &str, Option<&str>, &str, &[&str]); 7] = [
        ("GET", "https://accounts.firefox.com/", None, ff_ua, &["", "record", "tcp"]),
        ("GET", "https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/vpn-serverlist/records", None, ff_ua, &["", "record", "tcp"]),
        ("POST", "https://api.accounts.firefox.com/v1/account/login?keys=false", Some(login), vpn_ua, &["", "record"]),
        ("POST", "https://api.accounts.firefox.com/v1/account/login?keys=false", Some(login), ff_ua, &[""]),
        ("GET", "https://api.accounts.firefox.com/", None, ff_ua, &[""]),
        ("GET", "https://api.accounts.firefox.com/__heartbeat__", None, vpn_ua, &[""]),
        ("GET", "https://vpn.mozilla.org/api/v1/fpn/token", None, vpn_ua, &[""]),
    ];
    for (method, url, body, ua, splits) in probes {
        for split in splits.iter().copied() {
            let mut headers = vec![
                ("User-Agent".to_string(), ua.to_string()),
                ("Accept".to_string(), if method == "GET" && body.is_none() && url.ends_with('/') { "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" } else { "application/json" }.to_string()),
                ("Accept-Encoding".to_string(), "identity".to_string()),
            ];
            if body.is_some() {
                headers.push(("Content-Type".to_string(), "application/json".to_string()));
            }
            let req = HttpReq {
                method: method.to_string(),
                url: url.to_string(),
                headers,
                body: body.map(|b| b.to_string()),
                timeout: 20,
                split: split.to_string(),
                no_redirect: true,
                ..Default::default()
            };
            let mode = if split.is_empty() { "direct" } else { split };
            let ua_tag = if ua.starts_with("MozillaVPN") { "vpn-ua" } else { "ff-ua" };
            let t0 = Instant::now();
            let line = match http_blocking(req) {
                Ok(v) => {
                    let body = v["body"].as_str().unwrap_or("");
                    let snippet: String = body.chars().filter(|c| !c.is_control()).take(160).collect();
                    let hk: Vec<String> = v["headers"].as_object().map(|m| m.keys().cloned().collect()).unwrap_or_default();
                    format!("{mode:<6} {ua_tag:<6} {method:<4} {url} -> HTTP {} in {} ms | {snippet} | headers: {}", v["status"], t0.elapsed().as_millis(), hk.join(","))
                }
                Err(e) => format!("{mode:<6} {ua_tag:<6} {method:<4} {url} -> ERROR {e}"),
            };
            lines.push(line);
        }
    }
    std::fs::write(out, lines.join("\n") + "\n")
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() >= 3 && args[1] == "--reach-test" {
        let code = if reach_test(&args[2]).is_ok() { 0 } else { 1 };
        std::process::exit(code);
    }
    if args.len() >= 4 && args[1] == "--dump-configs" {
        let code = if dump_configs(&args[2], &args[3]).is_ok() { 0 } else { 1 };
        std::process::exit(code);
    }
    win::clear_stale_proxy(HTTP_PORT);
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            start, stop, status, logs, probe, test_servers, fetch_text, is_admin, relaunch_admin, open_url, engine_versions,
            http_request, wg_keypair, wg_public, md5_hex, tcp_ping, dns_bench, set_dns, list_processes, clipboard_read,
            save_text, qr_svg, qr_decode, qr_scan_screen, lan_ip, set_autostart, get_autostart, launched_at_startup,
            geph_rpc, geph_daemon, aux_stop, engine_present, speed_probe, speed_start, speed_status, speed_cancel, block_proxy, fx_web_login, fx_web_login_close
        ])
        .build(tauri::generate_context!())
        .expect("failed to start SABI PING")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let st = app.state::<AppState>();
                stop_all(&st);
                aux_kill(&st, "geph-reg");
            }
        });
}
