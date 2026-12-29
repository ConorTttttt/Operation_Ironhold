# Ironhold Phase 4.4.2 — Regression runner hang fix

The previous regression runner could hang after `host snapshots require shaped state and tick` on a machine without built-in `WebSocket`. In `network/lan-gateway.test.cjs`, a server was created before `new WebSocket` raised a `TypeError`, and the test server was not closed. The `node --test` child therefore did not exit. The last printed passing test was not itself the cause.

This build:

- Checks **Node.js 22+** and built-in `WebSocket` before starting the test suite. Unsupported Node versions fail immediately with installation guidance.
- Moves WebSocket creation into `try/finally` and checks the WebSocket requirement before opening network listeners.
- Bounds each JS/Python suite to **120 seconds** on GNU/Linux and prints an explicit timeout error instead of waiting indefinitely.
- Does not change gameplay, production MoQ code, or the native Rust driver.

## Run

```bash
cd ~/Downloads/Ironhold-TurboKart-4.4
node --version
bash RUN_GAME_REGRESSION_TESTS.sh
```

If Node is older than 22, install Node 22 with a version manager such as `nvm`:

```bash
# With nvm installed and loaded:
nvm install 22
nvm use 22
node --version
bash RUN_GAME_REGRESSION_TESTS.sh
```

If a prior test process is hung, press Ctrl+C to stop it first. If a Node test fails unexpectedly, run:

```bash
cd operation-ironhold-phase4-4/ironhold
node --test network/lan-gateway.test.cjs
```

This is a test-runner fix only. It does **not** demonstrate working native MoQ gameplay or verify the reported multiplayer UI bugs in a full browser session.
