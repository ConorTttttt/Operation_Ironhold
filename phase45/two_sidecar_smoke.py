#!/usr/bin/env python3
"""Actual browser-facing WebSocket IPC -> Node sidecars -> native QUIC/MoQ acceptance.
Two local test clients stand in for game renderers. Does NOT verify WebGL/gameplay.
Requires compiled Rust ELF from RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import secrets
import socket
import struct
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlencode

ROOT=Path(__file__).resolve().parents[1]
P4=ROOT/'operation-ironhold-phase4-4'
GAME=P4/'ironhold'
DRIVER=ROOT/'turbo-kart-main/target/debug/ironhold-moq-driver'
SIDECAR=GAME/'network/moq/sidecar.cjs'

spec=importlib.util.spec_from_file_location('moq_two_process',P4/'tests/moq_two_process.py')
moq=importlib.util.module_from_spec(spec)
spec.loader.exec_module(moq)


def free_tcp_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0));return s.getsockname()[1]


def read_exact(sock,n):
    out=bytearray()
    while len(out)<n:
        b=sock.recv(n-len(out))
        if not b:raise ConnectionError('WebSocket IPC closed')
        out.extend(b)
    return bytes(out)


class WS:
    def __init__(self,port,role,token,mode):
        end=time.monotonic()+10
        while True:
            try:
                sock=socket.create_connection(('127.0.0.1',port),timeout=2)
                break
            except ConnectionRefusedError:
                if time.monotonic()>end:raise
                time.sleep(.05)
        sock.settimeout(1.0)
        key=__import__('base64').b64encode(secrets.token_bytes(16)).decode()
        params=urlencode({'role':role,'mode':mode,'room':'looptest','token':token})
        req=f'GET /game?{params} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: http://127.0.0.1:8123\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n'
        sock.sendall(req.encode())
        header=bytearray()
        while not header.endswith(b'\r\n\r\n') and len(header)<4096:header+=read_exact(sock,1)
        if not header.startswith(b'HTTP/1.1 101 '):raise RuntimeError('Local sidecar rejected browser IPC: '+header.decode(errors='replace'))
        self.sock=sock

    def send(self,packet):
        raw=json.dumps(packet,separators=(',',':')).encode()
        mask=secrets.token_bytes(4);sz=len(raw)
        head=bytes([0x81])+(bytes([0x80|sz]) if sz<126 else bytes([0xFE])+struct.pack('>H',sz))
        self.sock.sendall(head+mask+bytes(b^mask[i%4] for i,b in enumerate(raw)))

    def receive(self,timeout):
        self.sock.settimeout(timeout)
        h=read_exact(self.sock,2)
        size=h[1]&127
        if size==126:size=struct.unpack('>H',read_exact(self.sock,2))[0]
        if size==127:raise ValueError('unbounded WS payload')
        mask=read_exact(self.sock,4) if h[1]&0x80 else None
        raw=read_exact(self.sock,size)
        if mask:raw=bytes(x^mask[i%4] for i,x in enumerate(raw))
        if h[0]&15!=1:raise ValueError('unexpected WS frame')
        return json.loads(raw)

    def expect(self,fn,timeout=12):
        end=time.monotonic()+timeout
        while time.monotonic()<end:
            try: m=self.receive(min(1, max(.05,end-time.monotonic())))
            except socket.timeout:continue
            if m.get('kind')=='moq-status' and m.get('state')=='error':raise RuntimeError('MoQ sidecar rejected native session: '+str(m))
            if fn(m):return m
        raise TimeoutError('browser-facing MoQ IPC did not deliver expected packet')

    def close(self):self.sock.close()


def smoke(mode,timeout):
    with tempfile.TemporaryDirectory(prefix='ironhold-sidecars-') as folder:
        tmp=Path(folder)
        pairs=moq.create_configs(tmp,GAME/'index.html',mode)
        endpoint_ids=[]
        for cfg,path in pairs:
            endpoint_ids.append(subprocess.check_output([str(DRIVER),'identity'],env=moq.env_for(path,cfg),text=True,timeout=10).strip())
        for i,(cfg,path) in enumerate(pairs):
            cfg['peer_endpoint_id']=endpoint_ids[1-i]
            moq.atomic_json(path,cfg)
        ports=[free_tcp_port(),free_tcp_port()]
        while ports[1]==ports[0]:ports[1]=free_tcp_port()
        tokens=[secrets.token_urlsafe(36),secrets.token_urlsafe(36)]
        digest=hashlib.sha256(DRIVER.read_bytes()).hexdigest()
        nodes=[];browsers=[];logs=[]
        try:
            for (cfg,path),port,token in zip(pairs,ports,tokens):
                env={**moq.env_for(path,cfg),'IRONHOLD_LOCAL_PORT':str(port),'IRONHOLD_LOCAL_TOKEN':token,
                     'IRONHOLD_MOQ_DRIVER':str(DRIVER),'IRONHOLD_MOQ_DRIVER_SHA256':digest,
                     'IRONHOLD_MOQ_DIALECT':'moq-ietf-draft16','IRONHOLD_ADMISSION_TYPE':'manual-pinned-lan',
                     'IRONHOLD_ALLOW_MANUAL_LAN':'1'}
                log=(tmp/f'{cfg["role"]}.sidecar.log').open('wb');logs.append(log)
                p=subprocess.Popen(['node',str(SIDECAR)],cwd=GAME,env=env,stdout=log,stderr=subprocess.STDOUT)
                nodes.append(p)
            for (cfg,_),port,token in zip(pairs,ports,tokens):
                browsers.append(WS(port,cfg['role'],token,mode))
            host,client=browsers
            for peer in browsers:
                m=peer.expect(lambda p:p.get('kind')=='moq-status' and p.get('state')=='ready',timeout)
                if m.get('transport')!='moq-ietf-draft16':raise RuntimeError('not draft16 MoQ')
            print('  PASS verified Rust MoQ sessions propagated to BOTH browser-facing IPCs',flush=True)
            client.send({'type':'hello','role':'client','room':'looptest','mode':mode})
            host.expect(lambda p:p.get('type')=='hello',timeout)
            host.send({'type':'ack','role':'host','room':'looptest','mode':mode,'matchId':'match45','matchRevision':1})
            client.expect(lambda p:p.get('type')=='ack' and p.get('matchId')=='match45',timeout)
            print('  PASS both directions of reliable game control events',flush=True)
            inp={'type':'input','role':'client','room':'looptest','mode':mode,'matchId':'match45',
                 'input':{**moq.valid_input(),'weapon':0}}
            def latest(sender,receiver,message,label):
                deadline=time.monotonic()+timeout
                while time.monotonic()<deadline:
                    sender.send(message)
                    try:
                        receiver.expect(lambda p:p.get('type')==message['type'],.3)
                        print(f'  PASS {label}',flush=True);return
                    except TimeoutError:pass
                raise TimeoutError('no delivery for '+label)
            latest(client,host,inp,'client input over native MoQ Latest and local IPC')
            snapshot={'type':'snapshot','role':'host','room':'looptest','mode':mode,'snapshot':{
                'tick':12,'matchId':'match45','matchRevision':1,'state':'playing','players':{'p1':{'x':1},'p2':{'x':2}},'ai':[]}}
            latest(host,client,snapshot,'host snapshot over native MoQ Latest and local IPC')
            client.send({'type':'shot','role':'client','room':'looptest','mode':mode,
                         'matchId':'match45','seq':1,'weapon':'rifle'})
            host.expect(lambda p:p.get('type')=='shot' and p.get('seq')==1,timeout)
            host.send({'type':'hit-confirmed','role':'host','room':'looptest','mode':mode,
                       'seq':1,'shooter':'p2','target':'p1','part':'body'})
            client.expect(lambda p:p.get('type')=='hit-confirmed' and p.get('seq')==1,timeout)
            print('  PASS shot and confirmed-hit events over native MoQ ReliableOrdered + local IPC',flush=True)
            print(json.dumps({'mode':mode,'driver':'real compiled native ELF','rust_moq':True,
                              'local_browser_ipc':True,'simulated_browsers':True,
                              'threejs_webgl_playtest':False,'physical_lan_test':False},indent=2))
        except Exception:
            for log in logs:log.flush()
            for file in tmp.glob('*.sidecar.log'):
                print(f'--- {file.name} last lines ---',file=sys.stderr)
                print('\n'.join(file.read_text(errors='replace').splitlines()[-18:]),file=sys.stderr)
            raise
        finally:
            for b in browsers:b.close()
            for p in nodes:
                if p.poll() is None:
                    p.terminate()
                    try:p.wait(timeout=3)
                    except subprocess.TimeoutExpired:p.kill();p.wait(timeout=3)
            for log in logs:log.close()

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--mode',choices=['coop','pvp','both'],default='both')
    parser.add_argument('--timeout',type=int,default=30)
    opts=parser.parse_args()
    if not DRIVER.is_file() or DRIVER.open('rb').read(4)!=b'\x7fELF':
        raise RuntimeError('build native ELF first using RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh')
    for mode in (['coop','pvp'] if opts.mode=='both' else [opts.mode]):
        print('PHASE 4.7.1 full-sidecar real MoQ smoke:',mode,flush=True)
        smoke(mode,opts.timeout)
if __name__=='__main__':
    try:main()
    except Exception as e:sys.exit('PHASE 4.7.1 SMOKE FAILED: '+str(e))
