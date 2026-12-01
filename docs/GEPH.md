# Geph engine (engine 7)

## Binary
- `jniLibs/{arm64-v8a,armeabi-v7a}/libgeph.so` is `geph5-client` built **unmodified from Geph's public source** in CI
  (`.github/workflows/build.yml`): tag `geph5-client-v0.5.5`, commit `cf2d90fbbd933b145c6fe1e426b4c908cdb9ca35`,
  Rust 1.100.1 + cargo-ndk 4.1.2, NDK 26.3, API 24, `--release --locked`, stripped. Cached per commit/toolchain.
- It is not committed to the repo. A local build without it still compiles; the Geph page then says the engine is
  missing and Auto skips Geph.
- Why source and not the official APK's `libgeph.so`: the earlier project took Geph's own binary out of the official APK
  after checking Geph's minisign-signed release manifest. Building from the public tag makes the release reproducible
  from source and keeps the licence chain simple (MPL-2.0 client, ISC libraries; see `THIRD_PARTY_NOTICES.md`).
  If the cross-build ever fails (vendored OpenSSL via `native-tls`, bundled SQLite and `ring` are the C parts), the
  fallback is that signed official APK binary.
- The binary has no `--version`; it takes `--config <file>` (YAML; JSON is written) and optional `--vpn-fd`, which this
  app does not use.

## How it runs (`engine/geph`)
- Exec'd from `nativeLibraryDir` like `libfoxybox.so` (with the `/system/bin/linker64` fallback), as a **loopback
  SOCKS5** on a free port. Device traffic: TUN → hev/zeptun (`SocksTunRelay`, MTU 1500, big TCP buffers, fake DNS) →
  [Iran split] → Geph. No HTTP/PAC listener, never a TCP control port: control is newline JSON-RPC on a unix socket in
  `noBackupFilesDir/geph/`.
- Iranian sites: with «Iranian sites direct» on (default), `DomesticSocksSplit` sits in front of Geph, so `.ir` and the
  app's Iran list leave directly. That split is CONNECT-only, so UDP is refused at once and QUIC falls back to TCP. With
  the setting off, hev talks to Geph directly and Geph's SOCKS carries UDP. Pause uses the split's direct-only mode.
- Never chained: Geph is the only tunnel in its session (the app itself is excluded from the VPN, so Geph's own
  sockets do not loop through it).
- "Connected" = `conn_info` reports `Connected` with a session **and** a real request through the SOCKS port answers
  (`LivePing.measure`). The service watchdog (same pattern and thresholds as Windscribe/Firefox VPN) re-checks every
  60 s, recovers after 3 failures or if the process/relay exits.
- `RUST_LOG=geph=info`; engine lines are filtered (route-race noise dropped) and rate-limited into the app log.

## Config (`GephConfig.kt`)
- Upstream `Config` is `deny_unknown_fields`: `GephConfigTest` pins the exact key set.
- `broker`, `tunneled_broker` and `broker_keys` are copied from upstream `binaries/geph5-app/default-config.yaml` at the
  same tag. If Geph stops answering, diff these first.
- `cache` is one file per account (`cache/db-<sha256[:32]>`): the network hands out ~20 connect tokens a day, a cold
  cache spends one per start. The ping probe uses a copy.
- Speed levers actually present upstream: `allow_direct` (a direct connection to the exit races the bridges; on by
  default, user toggle), exit choice, no `task_limit`. Geph keeps several sessions and bridge routes in parallel on its
  own; there is no separate multiplexing switch in v0.5.5's config.

## Account (`GephAccount.kt`)
- Free mode: if no account is stored, connect (or «ساخت حساب رایگان») runs Geph's proof-of-work registration
  (`start_registration` / `poll_registration` on a dry-run query engine). The account code is stored with
  `SecretFile` (Android Keystore AES-GCM, `noBackupFilesDir/secrets/geph-account.bin`).
- Sign-in: an existing account code (checked with `get_account_secret_status`), or a Geph 4 username/password
  (`signInLegacy`, not exposed in the UI yet).
- Level: Plus only with a known, unexpired `plus_expires_unix`; otherwise free → the picker lists free exits only.

## Exit choice
- A country picked by the user is tried alone.
- «Automatic»: the allowed country with the lowest latency measured in the last 3 days (every connect records one; the
  «پینگ» button on the Geph page probes up to 8 countries one at a time), then Geph's own `auto` as fallback.

## Not verified on a device
- The CI cross-build itself, the binary on arm64/armv7 phones, free-account registration time, connect time and speed
  from Iran, the Iran split with Geph, and UDP through Geph's SOCKS.
