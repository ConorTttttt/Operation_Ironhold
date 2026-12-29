# Two-computer Ironhold LAN diagnostic (WebSocket, NOT MoQ)

This test checks the browser game's existing Phase 3.5 host/client logic across physical devices. It is a **diagnostic prerequisite only**; peer-hosted browser authority is editable and must not be used as anti-cheat evidence.

## Prerequisites

- Node.js 22+ on Computer A; Python 3 on each computer; current Chrome/Chromium/Firefox with WebGL.
- Both computers on a PRIVATE TRUSTED LAN; permit TCP port `9443` from Computer B to Computer A.
- Copy this modified repository to each computer; make sure both copies are identical.
- For LAN, **WSS is compulsory**. Create a one-day TLS certificate for Computer A's private IP and explicitly trust it in your test browser/OS. Do not disable TLS validation in a public build.

## Computer A: diagnostic bridge and local game

Choose the IP of Computer A (example `192.168.1.20`) and generate a private one-day test certificate **outside the project directory**:

```bash
mkdir -p "$HOME/ironhold-local-tls"
openssl req -x509 -newkey rsa:3072 -sha256 -days 1 -nodes \
  -keyout "$HOME/ironhold-local-tls/key.pem" \
  -out "$HOME/ironhold-local-tls/cert.pem" \
  -subj '/CN=192.168.1.20' \
  -addext 'subjectAltName=IP:192.168.1.20,DNS:localhost'
```

Trust that *exact* certificate in your local testing browser/OS. Set the following environment variables (substitute your IP, secrets, and paths); do not commit or screenshot them:

```bash
export IRONHOLD_BIND=0.0.0.0
export IRONHOLD_PORT=9443
export IRONHOLD_DEV_TICKET='replace-with-at-least-32-random-characters'
export IRONHOLD_TLS_CERT="$HOME/ironhold-local-tls/cert.pem"
export IRONHOLD_TLS_KEY="$HOME/ironhold-local-tls/key.pem"
node network/lan-gateway.cjs
```

In a second shell inside the same `operation-ironhold-main` folder:

```bash
python3 -m http.server 8123 --bind 127.0.0.1
```

Visit this example on Computer A (percent-encode `gateway` if your tooling requires it):

```text
http://localhost:8123/index.html?localmp=host&mode=pvp&room=demo&transport=ws&gateway=wss%3A%2F%2F192.168.1.20%3A9443%2Fgame&ticket=YOUR_DEV_TICKET
```

## Computer B: local renderer and separate player

In the same copied folder, run `python3 -m http.server 8123 --bind 127.0.0.1` and visit:

```text
http://localhost:8123/index.html?localmp=client&mode=pvp&room=demo&transport=ws&gateway=wss%3A%2F%2F192.168.1.20%3A9443%2Fgame&ticket=YOUR_DEV_TICKET
```

Use `mode=coop` for both to test the shared host AI. Click Start on both. The host's status should transition through ready/countdown; the client should see host snapshots. The browser console exposes `ironholdLocalMPStats()` including the selected transport and snapshot tick. The result is **not** evidence of a native authoritative implementation, secure match admission, or MoQ transport.

## Troubleshooting

- Browser refuses to connect: verify trust for the exact self-signed certificate and its SAN IP, WSS URL, firewall and ticket.
- Mismatched mode/room: use identical `mode` and `room` parameters on both devices.
- `WINDOW / NETWORK` problems: watch browser console and the gateway process output; no proxy should downgrade WSS.
- Check whether your browser refuses to trust manually installed certificates on private IP addresses; use a testing hostname with correct certificate SAN if needed.
- Three.js CDN must be reachable or supplied from an appropriately licensed local copy: this environment could not fully run WebGL.
- If a host restarts, restart both browsers to avoid stale match ids until resync is improved.

**Do not expose port 9443 to the Internet or use this test bridge for public lobbies.**
