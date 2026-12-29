#!/usr/bin/env python3
"""Real (not mocked) two-process QUIC/MoQ loopback acceptance test for Ironhold.

Requires the compiled Turbo Kart draft-16 ironhold-moq-driver executable.
This script starts TWO separate Rust driver processes with distinct Ed25519
identities and UDP ports and exchanges game protocol envelopes both ways.
Neither WebSocket nor a fixture driver is used. No Holochain / browser involved.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import queue
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import zlib

GAME = "operation-ironhold"
TRACK = f"{GAME}/v2"


def udp_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def atomic_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=2) + "\n")
    path.chmod(0o600)


def create_configs(root: Path, index: Path, mode: str):
    match = secrets.token_hex(12)
    sha = hashlib.sha256(index.read_bytes()).hexdigest()
    expire = int(time.time()) + 600
    ports = [udp_port(), udp_port()]
    while ports[1] == ports[0]:
        ports[1] = udp_port()
    agents = ["uhCAk-ironhold-host", "uhCAk-ironhold-client"]
    configs = []
    for i, role in enumerate(("host", "client")):
        key = root / f"{role}.iroh-secret"
        with key.open("xb") as out:
            out.write(secrets.token_bytes(32))
        key.chmod(0o600)
        cfg = {
            "role": role, "room": "looptest", "mode": mode,
            "session_id": match, "local_agent": agents[i],
            "peer_agent": agents[1-i], "peer_endpoint_id": "PENDING_IDENTITY",
            "peer_ip": f"127.0.0.1:{ports[1-i]}",
            "bind_ip": f"127.0.0.1:{ports[i]}",
            "key_file": str(key), "content_sha256": sha,
            "expires_unix": expire,
        }
        p = root / f"{role}.json"
        atomic_json(p, cfg)
        configs.append((cfg, p))
    return configs


def env_for(cfg_path: Path, cfg: dict) -> dict:
    return {**os.environ, "IRONHOLD_MOQ_CONFIG": str(cfg_path),
            "IRONHOLD_ROLE": cfg["role"], "IRONHOLD_ROOM": cfg["room"],
            "IRONHOLD_MODE": cfg["mode"]}


class Driver:
    def __init__(self, executable: Path, cfg: dict, cfg_path: Path, work: Path):
        self.role = cfg["role"]
        self.messages: queue.Queue[dict] = queue.Queue(maxsize=2000)
        self.errpath = work / f"{self.role}.stderr"
        self.errfile = self.errpath.open("wb")
        self.p = subprocess.Popen([str(executable)], stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=self.errfile, env=env_for(cfg_path, cfg), bufsize=0)
        self.thread = threading.Thread(target=self._read, daemon=True)
        self.thread.start()

    def _read(self):
        try:
            assert self.p.stdout
            for line in self.p.stdout:
                if len(line) > 32_768:
                    raise RuntimeError("driver emitted oversized IPC message")
                value = json.loads(line)
                if not isinstance(value, dict):
                    raise RuntimeError("driver emitted non-object")
                self.messages.put(value, timeout=5)
        except Exception as exc:
            try:
                self.messages.put({"kind": "reader_error", "message": str(exc)}, timeout=1)
            except queue.Full:
                pass

    def send(self, packet: dict):
        if self.p.poll() is not None:
            raise RuntimeError(f"{self.role} driver exited {self.p.returncode}")
        data = json.dumps({"kind": "publish", "packet": packet}, separators=(",", ":")).encode() + b"\n"
        assert self.p.stdin
        self.p.stdin.write(data)
        self.p.stdin.flush()

    def expect(self, predicate, timeout: float, stage: str = "native MoQ message"):
        until = time.monotonic() + timeout
        ignored = []
        while True:
            left = until - time.monotonic()
            if left <= 0:
                raise TimeoutError(f"{self.role}: timed out waiting for {stage}; ignored IPC kinds={ignored[-8:]}")
            try:
                item = self.messages.get(timeout=min(left, 0.5))
            except queue.Empty:
                if self.p.poll() is not None:
                    raise RuntimeError(f"{self.role} driver exited {self.p.returncode}")
                continue
            if item.get("kind") in ("reader_error", "disconnected"):
                raise RuntimeError(f"{self.role}: {item}")
            if predicate(item):
                return item
            ignored.append(item.get("kind", "unknown"))

    def close(self):
        if self.p.poll() is None:
            self.p.terminate()
            try:
                self.p.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.p.kill()
                self.p.wait(timeout=3)
        self.errfile.close()


def packet(cfg: dict, lane: str, obj: dict | None = None, **extra) -> dict:
    role = cfg["role"]
    p = {"version": 2, "game": GAME, "room": cfg["room"], "mode": cfg["mode"],
         "role": role, "session_id": cfg["session_id"],
         "track": f"{TRACK}/{cfg['room']}/{cfg['mode']}/{role}/{lane}"}
    if obj is not None:
        p["payload"] = json.dumps({"role": role, "room": cfg["room"],
                                   "mode": cfg["mode"], **obj}, separators=(",", ":"))
    p.update(extra)
    if lane == "events" and "event_id" not in p:
        p["event_id"] = secrets.token_hex(16)
    return p


def valid_input():
    return {"seq": 1, "forward": 1, "strafe": 0, "yaw": 0, "pitch": 0,
            "sprint": False, "crouch": False, "jump": False, "reload": False}


def expect_latest(sender: Driver, receiver: Driver, packet_to_send: dict,
                  timeout: float, label: str):
    """Latest is explicitly lossy: repeat *same current state* during subscription warmup.

    A first datagram can legitimately arrive before the remote async subscriber
    finishes joining. Repeating the same state resembles the game's continuous
    input/snapshot stream; it does not relax reliable event assertions.
    """
    until = time.monotonic() + timeout
    tries = 0
    while time.monotonic() < until:
        tries += 1
        sender.send(packet_to_send)
        try:
            result = receiver.expect(
                lambda x: x.get("kind") == "received" and x.get("packet") == packet_to_send,
                min(0.25, max(0.05, until - time.monotonic())), label)
            print(f"  PASS {label} (attempts={tries})", flush=True)
            return result
        except TimeoutError:
            pass
    raise TimeoutError(f"{receiver.role}: never received {label} after {tries} Latest sends")


def test_driver(driver: Path, index: Path, mode: str, timeout: int):
    if not driver.is_file() or not os.access(driver, os.X_OK):
        raise RuntimeError(f"compiled native driver not executable: {driver}")
    # Linux acceptance test: reject scripts and JS test fixtures outright.
    # The build script compiles this executable from the uploaded Rust source.
    with driver.open('rb') as native_file:
        is_elf = native_file.read(4) == b'\x7fELF'
    if not is_elf:
        raise RuntimeError('test requires a compiled Linux ELF driver, not a script or fixture')
    if not index.is_file():
        raise RuntimeError(f"Ironhold index.html missing: {index}")
    results = {"tool": "Ironhold real native MoQ two-process smoke test",
               "transport": "moq-ietf-draft16 (QUIC/iroh)",
               "native_verified": False, "browser_verified": False,
               "two_physical_devices_verified": False,
               "holochain_admission_verified": False, "mode": mode,
               "completed": [], "elapsed_ms": None,
               "native_driver_sha256": hashlib.sha256(driver.read_bytes()).hexdigest(),
               "game_index_sha256": hashlib.sha256(index.read_bytes()).hexdigest()}
    start = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="ironhold-moq-") as temp:
        work = Path(temp)
        configs = create_configs(work, index, mode)
        identities = []
        for cfg, cfg_file in configs:
            ident = subprocess.check_output([str(driver), "identity"],
                env=env_for(cfg_file, cfg), text=True, timeout=10).strip()
            if not ident or len(ident) > 256 or "\n" in ident:
                raise RuntimeError("bad native endpoint public identity")
            identities.append(ident)
        if identities[0] == identities[1]:
            raise RuntimeError("host/client identities are identical")
        results["completed"].append("distinct native Ed25519 endpoint identities")
        for i, (cfg, path) in enumerate(configs):
            cfg["peer_endpoint_id"] = identities[1-i]
            atomic_json(path, cfg)
        hosts = []
        try:
            for cfg, path in configs:
                hosts.append(Driver(driver, cfg, path, work))
            host, client = hosts
            for node in hosts:
                print(f"  waiting for {node.role} authenticated native handshake...", flush=True)
                ready = node.expect(lambda m: m.get("kind") == "ready", timeout, "native ready handshake")
                if (ready.get("peer_verified") is not True or
                    ready.get("admission_verified") is not True or
                    ready.get("transport") != "moq-ietf-draft16" or
                    ready.get("session_id") != configs[0][0]["session_id"] or
                    ready.get("admission_type") != "manual-pinned-lan"):
                    raise RuntimeError(f"{node.role}: incorrect native handshake")
            results["completed"].append("two native processes completed pinned QUIC/MoQ handshake")
            hcfg, ccfg = configs[0][0], configs[1][0]
            c_input = packet(ccfg, "inputs", {"type": "input", "input": valid_input(), "matchId": "match1"})
            expect_latest(client, host, c_input, timeout, "client input on MoQ Latest")
            results["completed"].append("client input arrived over MoQ Latest")
            snapshot = {"type": "snapshot", "snapshot": {
                "tick": 12, "matchId": "match1", "state": "playing",
                "players": {"p1": {"x": 1}, "p2": {"x": 2}}, "ai": []}}
            h_state = packet(hcfg, "snapshots", snapshot)
            # Guarantee an appropriately compressed actual representative object.
            if len(zlib.compress(json.dumps(h_state, separators=(",", ":")).encode(), 1)) > 1024:
                raise RuntimeError("representative snapshot exceeds native Latest lane capacity")
            expect_latest(host, client, h_state, timeout, "host snapshot on MoQ Latest")
            results["completed"].append("host snapshot arrived over MoQ Latest")
            shot = packet(ccfg, "events", {"type": "shot", "seq": 1, "matchId": "match1"})
            client.send(shot)
            host.expect(lambda x: x.get("kind") == "received" and x.get("packet") == shot, timeout, "shot event ReliableOrdered")
            results["completed"].append("shot intent arrived over MoQ ReliableOrdered")
            receipt = packet(hcfg, "receipts", receipt_for=shot["event_id"])
            host.send(receipt)
            client.expect(lambda x: x.get("kind") == "received" and x.get("packet") == receipt, timeout, "shot receipt ReliableOrdered")
            results["completed"].append("shot receipt arrived over MoQ ReliableOrdered")
            hit = packet(hcfg, "events", {"type": "hit-confirmed", "seq": 1, "shooter": "p2", "target": "p1"})
            host.send(hit)
            client.expect(lambda x: x.get("kind") == "received" and x.get("packet") == hit, timeout, "confirmed hit ReliableOrdered")
            results["completed"].append("confirmed-hit event arrived host to client")
            receipt2 = packet(ccfg, "receipts", receipt_for=hit["event_id"])
            client.send(receipt2)
            host.expect(lambda x: x.get("kind") == "received" and x.get("packet") == receipt2, timeout, "confirmed-hit receipt ReliableOrdered")
            results["completed"].append("hit receipt arrived client to host")
            results["native_verified"] = True
            results["elapsed_ms"] = round((time.monotonic()-start)*1000)
            return results
        except Exception:
            for n in hosts:
                if n.errpath.exists():
                    lines = n.errpath.read_text(errors="replace").splitlines()[-25:]
                    if lines:
                        print(f"[{n.role} native stderr, last 25 lines]\n" + "\n".join(lines), file=sys.stderr)
            raise
        finally:
            for n in hosts:
                n.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--driver", required=True, type=Path, help="compiled ironhold-moq-driver binary")
    parser.add_argument("--index", required=True, type=Path, help="exact Ironhold index.html for content fingerprint")
    parser.add_argument("--mode", choices=("coop", "pvp"), default="coop")
    parser.add_argument("--timeout", type=int, default=75)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    if args.timeout < 5 or args.timeout > 240:
        parser.error("timeout must be 5..240 seconds")
    try:
        result = test_driver(args.driver.resolve(), args.index.resolve(), args.mode, args.timeout)
        print(json.dumps(result, indent=2))
        if args.report:
            args.report.write_text(json.dumps(result, indent=2) + "\n")
        return 0
    except Exception as exc:
        print(f"NATIVE MoQ TEST FAILED: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
