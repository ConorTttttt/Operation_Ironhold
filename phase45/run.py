#!/usr/bin/env python3
"""Launch local-only Ironhold browser server and verified native MoQ sidecar.
Dev mode only; the browser still runs simulation and carries a local token.
"""
import argparse
import hashlib
import http.server
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import threading
import time
from urllib.parse import quote
from session_setup import validate_common

ROOT=Path(__file__).resolve().parents[1]
GAME=ROOT/'operation-ironhold-phase4-4/ironhold'
DRIVER=ROOT/'turbo-kart-main/target/debug/ironhold-moq-driver'

def startup(directory, http_port, sidecar_port):
    directory=Path(directory).expanduser().resolve()
    cfgpath=directory/'config.json'
    cfg=json.loads(cfgpath.read_text())
    session=json.loads((directory/'session.json').read_text())
    validate_common(session)
    if cfg['role'] not in ('host','client') or cfg['room']!=session['room'] or cfg['mode']!=session['mode'] or cfg['session_id']!=session['session_id']:
        raise ValueError('session/config mismatch')
    if cfgpath.stat().st_mode&0o077 or (directory/'local-token').stat().st_mode&0o077:
        raise ValueError('config/token permissions too broad: chmod 600')
    if not DRIVER.is_file() or DRIVER.open('rb').read(4)!=b'\x7fELF':
        raise ValueError('compiled native Linux driver missing; run RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh')
    token=(directory/'local-token').read_text().strip()
    if len(token)<24:raise ValueError('weak local token')
    digest=hashlib.sha256(DRIVER.read_bytes()).hexdigest()
    env={**os.environ,'IRONHOLD_LOCAL_PORT':str(sidecar_port),
         'IRONHOLD_ROLE':cfg['role'],'IRONHOLD_ROOM':cfg['room'],'IRONHOLD_MODE':cfg['mode'],
         'IRONHOLD_LOCAL_TOKEN':token,'IRONHOLD_ALLOW_MANUAL_LAN':'1',
         'IRONHOLD_ADMISSION_TYPE':'manual-pinned-lan','IRONHOLD_MOQ_DIALECT':'moq-ietf-draft16',
         'IRONHOLD_MOQ_DRIVER':str(DRIVER),'IRONHOLD_MOQ_DRIVER_SHA256':digest,
         'IRONHOLD_MOQ_CONFIG':str(cfgpath)}
    sidecar=GAME/'network/moq/sidecar.cjs'
    node=subprocess.Popen(['node',str(sidecar)],cwd=GAME,env=env)
    try:
        # Ensures HTTP is only on this machine, never the LAN.
        class QuietHandler(http.server.SimpleHTTPRequestHandler):
            def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(GAME),**kwargs)
        httpd=http.server.ThreadingHTTPServer(('127.0.0.1',http_port),QuietHandler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        query=f'localmp={cfg["role"]}&mode={cfg["mode"]}&room={cfg["room"]}&transport=moq&moqToken={quote(token)}'
        if sidecar_port!=9564:query+=f'&sidecar=ws%3A%2F%2F127.0.0.1%3A{sidecar_port}%2Fgame'
        print('\nPHASE 4.7.1 — LIVE MOQ DEVELOPMENT SESSION',flush=True)
        print('Open THIS URL in a browser on this machine only:',flush=True)
        print(f'http://127.0.0.1:{http_port}/index.html?{query}',flush=True)
        print('\nNOTE: local IPC token appears in browser URL/history. Never share this URL or your config directory.',flush=True)
        print('Note: manual-pinned LAN admission is not Holochain or ranked anti-cheat.',flush=True)
        print('The other computer must run its own copy with a matching session. Press Ctrl+C to stop.',flush=True)
        while node.poll() is None:
            time.sleep(.3)
        raise RuntimeError(f'native MoQ sidecar terminated with code {node.returncode}')
    finally:
        if 'httpd' in locals():httpd.shutdown();httpd.server_close()
        if node.poll() is None:
            node.terminate()
            try:node.wait(timeout=4)
            except subprocess.TimeoutExpired:node.kill();node.wait(timeout=2)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--config-dir',required=True)
    parser.add_argument('--http-port',type=int,default=8123)
    parser.add_argument('--sidecar-port',type=int,default=9564)
    args=parser.parse_args()
    if not 1024<=args.http_port<=65535 or not 1024<=args.sidecar_port<=65535:raise ValueError('invalid local ports')
    startup(args.config_dir,args.http_port,args.sidecar_port)
if __name__=='__main__':
    try:main()
    except KeyboardInterrupt:pass
    except (ValueError,OSError,RuntimeError,KeyError) as exc:sys.exit('IRONHOLD 4.7.1 STARTUP ERROR: '+str(exc))
