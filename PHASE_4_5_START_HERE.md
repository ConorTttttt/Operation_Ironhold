# Operation Ironhold Phase 4.5 — Browser ↔ Native Sidecar ↔ Real MoQ (Linux)

Status: **integration code and setup shipped, real Rust MoQ driver validated by user's previous 4.4.3 test on one PC; Phase 4.5's new end-to-end test and live WebGL/LAN matches are NOT yet verified**. This build is an engineering test, not a release for ranked PvP.

## Components

- `operation-ironhold-phase4-4/ironhold/index.html`: Ironhold 3D game, Hybrid graphics, experimental co-op and PvP. Now displays explicit MoQ sidecar status and suppresses referrer leakage from URL development token.
- `operation-ironhold-phase4-4/ironhold/multiplayer/moq-bridge.js`: on-device browser → sidecar WebSocket IPC, **not** inter-machine gameplay transport.
- `operation-ironhold-phase4-4/ironhold/network/moq/sidecar.cjs`: loopback-only Node sidecar, pinned ELF SHA-256, source/role validation, bounded events and receipt replay.
- `turbo-kart-main/` including Rust `ironhold-moq-driver` workspace integration. Inter-machine traffic uses authenticated **QUIC/iroh + MoQT draft 16**. A driver is **not** included as precompiled ELF; compile it locally.
- `phase45/session_setup.py`: key generation, public peer offer exchange and pinned session config; no private keys go into exchanged offers.
- `RUN_MOQ_45.sh`: local Ironhold HTTP server + Node sidecar + verified native Rust driver, started per device.
- `RUN_MOQ_45_FULL_PATH_SMOKE.sh`: exercise simulated browser messages → two separate local Node sidecars → two distinct real Rust MoQ peers and back. No WebGL, no physical LAN verification.

## Step 1. Prerequisites (both Ubuntu/Debian Linux computers)

```bash
sudo apt update
sudo apt install -y build-essential pkg-config libssl-dev clang cmake curl git python3 unzip
# Rust must be installed as in previous phases. Node.js 22 is recommended.
node --version
cargo --version
```

Extract on each computer (exact paths may vary):

```bash
cd ~/Downloads
unzip operation-ironhold-turbo-kart-phase4-5.zip
cd Ironhold-TurboKart-4.5
```

Build and test native Rust MoQ driver (first build requires network access to crates):

```bash
bash RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh
```

This should run Rust unit tests and the existing two-native-process MoQ loopback checks for **both** co-op and PvP. The executable is `turbo-kart-main/target/release/ironhold-moq-driver`.

Next, run the *new full-sidecar* acceptance test:

```bash
bash RUN_MOQ_45_FULL_PATH_SMOKE.sh
```

Success means two simulated browser WebSocket IPC clients sent `hello/ack`, `input/snapshot` and `shot/hit-confirmed` through **real** Node sidecars and the native QUIC/MoQ peers. It still does not prove a full WebGL match.

You may also run:

```bash
bash RUN_GAME_REGRESSION_TESTS.sh
python3 -m unittest discover -s phase45/tests -v
```

## Step 2A. Easiest FIRST playable attempt — one Linux computer, two tabs through native MoQ

This is a functional bridge check, not a realistic simultaneous two-human playtest. Browser background throttling and focus are limitations.

**Terminal 1** in the `Ironhold-TurboKart-4.5` directory:

```bash
python3 phase45/session_setup.py host \
  --dir "$HOME/ironhold45-host" --ip 127.0.0.1 --port 47443 \
  --room test45 --mode coop --minutes 60
python3 phase45/session_setup.py client \
  --dir "$HOME/ironhold45-client" \
  --session "$HOME/ironhold45-host/session.json" \
  --ip 127.0.0.1 --port 47444
python3 phase45/session_setup.py finish \
  --dir "$HOME/ironhold45-host" \
  --peer-offer "$HOME/ironhold45-client/client.offer.json"
python3 phase45/session_setup.py finish \
  --dir "$HOME/ironhold45-client" \
  --peer-offer "$HOME/ironhold45-host/host.offer.json"
```

**Terminal 2** (host):

```bash
cd ~/Downloads/Ironhold-TurboKart-4.5
bash RUN_MOQ_45.sh "$HOME/ironhold45-host" 8123 9564
```

**Terminal 3** (client):

```bash
cd ~/Downloads/Ironhold-TurboKart-4.5
bash RUN_MOQ_45.sh "$HOME/ironhold45-client" 8124 9565
```

Each terminal prints a **different local URL containing a development IPC token**. Open the two URLs in separate tabs on the same computer. Both choose `READY UP`, then after the countdown choose `ENTER MATCH`. Only the test machine itself can access its local HTTP and sidecar ports. Do not paste URLs with `moqToken` into bug reports.

Note: to repeat this with PvP or after expiry, use **new directories** and `--mode pvp` for the host. The setup intentionally refuses to overwrite identities or permit files.

## Step 2B. Physical two-computer LAN (recommended after smoke tests)

Both computers must have the **same exact archive/build** and working Rust driver. Verify `sha256sum operation-ironhold-phase4-4/ironhold/index.html` matches on both.

Use **LAN IPv4 addresses**, not `127.0.0.1` for the peer connection; find them with `hostname -I` on each machine. Example only:

- Host 192.168.1.10
- Client 192.168.1.20

On **host**:

```bash
cd ~/Downloads/Ironhold-TurboKart-4.5
python3 phase45/session_setup.py host \
  --dir "$HOME/ironhold45-host" \
  --ip 192.168.1.10 --port 47443 \
  --room test45 --mode coop --minutes 60
```

Exchange **only public** `session.json` and `host.offer.json` with the client, e.g. via a trusted file transfer or SCP:

```bash
scp ~/ironhold45-host/session.json ~/ironhold45-host/host.offer.json sf@192.168.1.20:~/Downloads/
```

On **client**:

```bash
cd ~/Downloads/Ironhold-TurboKart-4.5
python3 phase45/session_setup.py client \
  --dir "$HOME/ironhold45-client" --session ~/Downloads/session.json \
  --ip 192.168.1.20 --port 47444
# Give host only the public client offer:
scp ~/ironhold45-client/client.offer.json sf@192.168.1.10:~/Downloads/
```

On **host**, finish binding to the client's offered Ed25519 endpoint identity:

```bash
python3 phase45/session_setup.py finish \
  --dir "$HOME/ironhold45-host" --peer-offer ~/Downloads/client.offer.json
```

On **client**, finish binding to the host's offered endpoint identity:

```bash
python3 phase45/session_setup.py finish \
  --dir "$HOME/ironhold45-client" --peer-offer ~/Downloads/host.offer.json
```

Start on **host** and **client** promptly (within roughly 30 seconds of one another; native peer discovery has a bounded ~45-second timeout). If either exits before handshake, restart both launchers:

Start on **host**:

```bash
bash RUN_MOQ_45.sh "$HOME/ironhold45-host"
```

Start on **client**:

```bash
bash RUN_MOQ_45.sh "$HOME/ironhold45-client"
```

Open the **local** URL printed on each computer (do not open the host's browser URL on the client). Each user clicks `READY UP`, waits for countdown, then clicks `ENTER MATCH` to acquire pointer lock. Both devices must allow private-network UDP traffic on the specified ports (47443 and 47444); avoid opening those ports to the public Internet. If UFW is enabled, configure narrowly scoped LAN firewall rules for the relevant peer IP only. This prototype uses **DirectOnly** iroh; NAT traversal/relaying and Internet play are not yet configured here.

## Test scenarios

1. Co-op: both players READY; verify movement, enemy snapshots, shooting, reload and all four weapons; pause, die, and unpause without a stuck character.
2. PvP: regenerate a **fresh session** in `--mode pvp`, verify hit registration, score, death/respawn and collision with cover.
3. Quit the client; host must report disconnect. Restarting requires a fresh authorization flow if the permit expires.
4. Measure FPS and latency; keep browser console (`F12`) and **redacted** sidecar stderr. Never upload tokens, endpoint secrets or full private config JSON.

## Security and scope boundaries

- Manual LAN pairing is **not Holochain authorization**, and public offers must be exchanged over a trusted channel; anyone swapping an offer can potentially redirect the connection before it gets pinned.
- The local IPC token in a browser URL is for **development only**. HTTP, JavaScript and renderer memory are not a safe keystore. The game sets `Referrer-Policy: no-referrer` through `<meta>` to reduce token exposure.
- Game simulation and Sector 7 collision checks still run in editable browser JavaScript. **Do not claim production anti-cheat or ranked PvP security** until the simulation migrates to a protected host.
- The new smoke test uses simulated browser IPC clients, not a real WebGL renderer. Neither a physical two-PC playtest nor Holochain lobby integration is automatically proven by passing it.
- This uses peer-hosted play without host migration or guaranteed continuity on disconnect.

## Troubleshooting

- `driver missing`: run `bash RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh` in this extracted folder. Another version's compiled binary is not used automatically.
- `session expired`: recreate both private directories and offers. No automatic extension or downgrade.
- `peer proof`: verify identical `index.html` content SHA, both offers, session ID, mode and expiry; compare endpoint fingerprints out of band.
- `connection timeout`: verify peer IPv4, UDP ports and firewall; don't use 127.0.0.1 across physical computers.
- `browser MoQ unavailable`: confirm sidecar process is running locally on 9564, exact printed token URL, JavaScript console and `/network/moq/sidecar.cjs` native stderr.
- `snapshot budget`: >1024 compressed bytes are intentionally rejected; reduce state/enable interest management rather than disabling the guard.
- Native smoke passes but real game fails: capture `ironholdLocalMPStats()` from each browser console along with redacted native logs and describe the exact input that failed.

## Acceptance gates

- Gate A: `RUN_GAME_REGRESSION_TESTS.sh` and new setup tests pass. Verified in packaging environment.
- Gate B: `RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh` (real native Rust QUIC/MoQ) passes. Previously passed in the user's **4.4.3** build, but must be re-run against this archive.
- Gate C: **NEW** `RUN_MOQ_45_FULL_PATH_SMOKE.sh` passes for both modes. **Not run** in packaging environment without Cargo/Rust.
- Gate D: two browser windows display correct synchronized Sector 7 scene over MoQ. **Not run** in packaging environment.
- Gate E: two physical Linux computers pass co-op/PvP checks with documented RTT and reliable disconnect behavior. **Not run**.
- Gate F: authoritative native simulation + Holochain admission. **Not implemented**.
