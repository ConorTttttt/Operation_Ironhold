# Operation Ironhold Phase 4.4 + original Turbo Kart — combined package

This ZIP combines the **unchanged files** from the two uploaded ZIP archives:

- `turbo-kart-main/` — original supplied Turbo Kart Rust workspace and other project files.
- `operation-ironhold-phase4-4/` — modified Ironhold, Rust driver overlay, test harness, documentation and regression tests.

Both source trees are preserved. The helper scripts at the root are new packaging conveniences. On the first native build, the driver installer **does modify the extracted `turbo-kart-main/Cargo.toml`** and installs `apps/ironhold-moq-driver/`; it saves `Cargo.toml.pre-ironhold-driver.bak`. It does not modify the original downloaded ZIP.

**CURRENT STATUS:** The game has a MoQ adapter; the Rust driver *source* has been written but has **not** been compiled or connected over QUIC in the source environment. A successful JavaScript/Python test does not mean two-computer MoQ gameplay works. Browser authority is not secure for ranked PvP, and Holochain production admission is not integrated. These commands are for Linux development, not a released network game.

## A. Unzip and run the original Ironhold game (single player)

```bash
unzip operation-ironhold-turbo-kart-phase4-4-combined.zip
cd Ironhold-TurboKart-4.4
bash RUN_IRONHOLD_LOCAL.sh
```

Open <http://127.0.0.1:8123/index.html> in a Chromium/Chrome/Firefox desktop browser with WebGL. The game loads Three.js from an external CDN, so Internet access (or an equivalent licensed local asset arrangement) is required. Press Ctrl+C in the terminal to stop the local server.

## B. Test the Ironhold Phase 4.4 JavaScript and Python components

Prerequisites: **Node.js 22 or newer (required for the built-in WebSocket API)**, Python 3 and GNU coreutils (`timeout`).

```bash
cd Ironhold-TurboKart-4.4  # only if not already there
bash RUN_GAME_REGRESSION_TESTS.sh
```

This runs the existing node:test suite and Python unittest suite. It now checks the Node version and uses a 120-second timeout for each suite. See `TEST_HANG_FIX_4_4_2.md` if the previous release got stuck after a passing network assertion. The JS fixtures need Linux execute permission; the script restores it on the *extracted* files if the unzip program stripped it.

## C. Build native Rust MoQ driver and test two actual processes on Linux

Recommended: Ubuntu/Debian Linux x86_64. Install dependencies using your distro's package manager. For a typical Ubuntu system:

```bash
sudo apt-get update
sudo apt-get install -y build-essential pkg-config libssl-dev clang cmake git curl python3 unzip
```

Install a compatible Rust/Cargo toolchain if you do not already have one. Standard rustup installation:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
cargo --version
rustc --version
```

**Review external installation scripts before running them.** The Cargo workspace uses many pinned upstream dependencies, so the first build requires network access or an existing Cargo cache, sufficient storage and time.

From the root of **the extracted combined archive**:

```bash
cd Ironhold-TurboKart-4.4  # only if not already there
bash RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh
```

The launcher is safe to rerun: it installs the driver overlay into the extracted Turbo Kart workspace only if absent, then executes these commands:

```bash
cd turbo-kart-main
cargo test -p ironhold-moq-driver
cargo build --release -p ironhold-moq-driver
cd ../operation-ironhold-phase4-4
python3 tests/moq_two_process.py \
  --driver ../turbo-kart-main/target/release/ironhold-moq-driver \
  --index ironhold/index.html --mode coop --report docs/native-coop-test-results.json
python3 tests/moq_two_process.py \
  --driver ../turbo-kart-main/target/release/ironhold-moq-driver \
  --index ironhold/index.html --mode pvp --report docs/native-pvp-test-results.json
```

Only if both tests PASS do you have verified **native two-process loopback** MoQ exchanges of input, snapshot, shot, hit confirmation and receipts. This is **not** a full two-browser or two-physical-device game test. The native driver source may require API corrections before compiling; the compilation result was not verified when this ZIP was created. If Cargo fails, retain the full output and fix that specific error before continuing. No mock fallback is provided.

## D. Open the MoQ-configured Ironhold client (after a native peer is connected)

The MoQ browser bridge expects **a separate native driver and local Node sidecar on each player machine**. Loading `transport=moq` alone does not establish a connection. The driver uses **explicit pinned endpoint IDs**, matching short-lived session descriptors, native secret-key files (0600), local SHA-256 content hashes and UDP ports. These must be configured on both PCs first; detailed reference configs are in `operation-ironhold-phase4-4/docs/native-config-host.example.json` and `native-config-client.example.json`. `operation-ironhold-phase4-4/README.md` describes the native loopback test and known limitations.

After you configure a validated *host* native session (`IRONHOLD_MOQ_CONFIG` pointing to a host config file), start the local sidecar in **terminal 1** on host:

```bash
cd Ironhold-TurboKart-4.4/operation-ironhold-phase4-4/ironhold
export IRONHOLD_ROLE=host
export IRONHOLD_ROOM=r1
export IRONHOLD_MODE=coop    # change to pvp on BOTH peers for PvP
export IRONHOLD_MOQ_CONFIG=/absolute/path/to/host.json
export IRONHOLD_MOQ_DRIVER=/absolute/path/to/turbo-kart-main/target/release/ironhold-moq-driver
export IRONHOLD_MOQ_DRIVER_SHA256="$(sha256sum "$IRONHOLD_MOQ_DRIVER" | awk '{print $1}')"
export IRONHOLD_LOCAL_TOKEN="$(python3 -c 'import secrets;print(secrets.token_urlsafe(32))')"
export IRONHOLD_MOQ_DIALECT=moq-ietf-draft16
export IRONHOLD_ADMISSION_TYPE=manual-pinned-lan
export IRONHOLD_ALLOW_MANUAL_LAN=1
node network/moq/sidecar.cjs
```

In **terminal 2** on host:

```bash
cd Ironhold-TurboKart-4.4/operation-ironhold-phase4-4/ironhold
python3 -m http.server 8123 --bind 127.0.0.1
```

Host browser URL (replace the token with the one printed/set in terminal 1):

```text
http://127.0.0.1:8123/index.html?localmp=host&mode=coop&room=r1&transport=moq&moqToken=YOUR_HOST_LOCAL_TOKEN
```

Repeat on **client PC** with its *own* `client.json`, `IRONHOLD_ROLE=client`, own `IRONHOLD_LOCAL_TOKEN`, but the same room, mode, session ID, expiry and content hash. Open URL using `localmp=client` and the client's local token. This is a **manual/private-LAN experiment only**. Never forward the Node sidecar port (`9564`), expose the pinned-LAN driver to the Internet or reuse the development URL bearer tokens for production.

**Not provided by this release:** automatic peer key exchange, LAN session invitation flow, working Holochain admission, native anti-cheat game authority, validated physical-LAN gameplay. Consequently the configuration steps above are an integration *recipe*, not a verified playable multiplayer setup. Run section C first.

## E. Quick troubleshooting

- `cargo: command not found`: install Rust as in section C, then `source "$HOME/.cargo/env"`.
- `driver already installed`: `RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh` supports reruns. The original Phase 4.4 `scripts/build_and_test_on_linux.sh` does not.
- Native test times out: inspect `native-coop-test-results.json`/`native-pvp-test-results.json` if created; verify firewall, UDP loopback, Rust driver output. Test fails closed without the real ELF executable.
- JS tests fail to spawn `.cjs`: use the top-level regression script; it sets executable permissions on fixture files. Do not substitute fixtures for native driver.
- Browser blank: check CDN connectivity, WebGL, browser console, and local HTTP server.
- MoQ never shows ready: the native Rust peers must independently authenticate and match exact config fields and expiration, and local sidecar must be running.

## Files and provenance

`SOURCE_ARCHIVES.json` lists SHA-256 of the two source archives. `RUN_GAME_REGRESSION_TESTS.sh`, `RUN_IRONHOLD_LOCAL.sh`, and `RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh` were added for this combined delivery; these scripts do not add new gameplay functionality.
