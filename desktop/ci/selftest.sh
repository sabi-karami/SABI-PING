#!/usr/bin/env bash
# CI self-test: validate generated engine configs with the real engines, then a live probe.
set -uo pipefail
cd "$(dirname "$0")/.."
T=src-tauri/target/release
E=src-tauri/engines
node ci/selftest.mjs outbounds.json
rm -rf cfg; "$T/sabi-ping.exe" --dump-configs "$PWD/cfg" "$PWD/outbounds.json"
for i in $(seq 1 20); do [ -f cfg/sing-box.json ] && break; sleep 0.5; done
ls -la cfg
fail=0
for f in cfg/xray-*.json; do
  if "$E/xray.exe" run -test -c "$f" > /tmp/x.log 2>&1; then echo "OK   xray -test $f"; else echo "FAIL xray -test $f"; tail -5 /tmp/x.log; fail=1; fi
done
if "$E/sing-box.exe" check -c cfg/sing-box.json; then echo "OK   sing-box check"; else echo "FAIL sing-box check"; fail=1; fi
# Live probe (informational): parallel ping test exactly like the app does.
"$E/xray.exe" run -c cfg/xray-test.json > /tmp/xt.log 2>&1 &
XP=$!; sleep 4
ok=0; n=$(jq '.inbounds|length' cfg/xray-test.json)
for i in $(seq 0 $((n-1))); do
  ( curl -s -o /dev/null -m 8 -w "%{http_code}" --socks5-hostname 127.0.0.1:$((31000+i)) http://cp.cloudflare.com/generate_204 > /tmp/p$i ) &
done
sleep 11
for i in $(seq 0 $((n-1))); do [ "$(cat /tmp/p$i 2>/dev/null)" = "204" ] && ok=$((ok+1)); done
echo "LIVE  $ok / $n servers answered through Xray from the CI runner"
kill $XP 2>/dev/null
# Firefox VPN control plane (informational): Rust reach relays, then the app's firefox.js.
rm -f reach.txt; "$T/sabi-ping.exe" --reach-test "$PWD/reach.txt"
for i in $(seq 1 240); do [ -f reach.txt ] && break; sleep 1; done
sed 's/^/REACH /' reach.txt 2>/dev/null || echo "REACH no output"
timeout 120 node ci/fxtest.mjs || echo "fxtest exited $?"
exit $fail
