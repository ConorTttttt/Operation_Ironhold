#!/usr/bin/env python3
"""Manually pinned LAN sessions for Ironhold Phase 4.5.
Public session/offer exchange is OUT OF BAND; NOT Holochain admission.
Private endpoint keys and browser-to-local-sidecar tokens NEVER leave this machine.
"""
from __future__ import annotations
import argparse
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
from driver_path import driver_path

ROOT=Path(__file__).resolve().parents[1]
INDEX=ROOT/'operation-ironhold-phase4-4/ironhold/index.html'
DRIVER=driver_path()
SAFE=re.compile(r'^[a-zA-Z0-9_-]{1,32}$')


def write_private(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd=os.open(path, os.O_WRONLY|os.O_CREAT|os.O_EXCL, 0o600)
    with os.fdopen(fd,'wb') as f:
        f.write(data if isinstance(data, bytes) else (json.dumps(data,indent=2)+'\n').encode())


def write_public(path, data):
    if path.exists():
        raise ValueError(f'refusing to overwrite {path}')
    path.write_text(json.dumps(data,indent=2)+'\n', encoding='utf8')
    path.chmod(0o644)


def load(path):
    data=json.loads(Path(path).read_text(encoding='utf8'))
    if not isinstance(data,dict):raise ValueError(f'non-object config: {path}')
    return data


def ipv4(ip):
    obj=ipaddress.ip_address(ip)
    if obj.version!=4 or obj.is_unspecified or obj.is_multicast or obj.is_link_local:
        raise ValueError('explicit IPv4 address required')
    return str(obj)


def validate_common(session):
    if session.get('kind')!='ironhold-manual-pinned-lan-v1':raise ValueError('bad session kind')
    if not SAFE.fullmatch(session.get('room','')) or session.get('mode') not in ('coop','pvp'):
        raise ValueError('invalid room/mode')
    if not SAFE.fullmatch(session.get('session_id','')):raise ValueError('invalid session id')
    if not re.fullmatch('[0-9a-f]{64}',session.get('content_sha256','')):raise ValueError('invalid content hash')
    if hashlib.sha256(INDEX.read_bytes()).hexdigest()!=session['content_sha256']:
        raise ValueError('local index.html differs from host; use identical build')
    now=int(time.time());expires=session.get('expires_unix')
    if not isinstance(expires,int) or not now<expires<=now+24*3600:
        raise ValueError('session expired or expires too far in future')


def check_offer(offer, session, expected_role):
    if offer.get('kind')!='ironhold-peer-offer-v1' or offer.get('role')!=expected_role:
        raise ValueError('wrong peer role / offer type')
    for k in ('session_id','room','mode','content_sha256','expires_unix'):
        if offer.get(k)!=session.get(k):raise ValueError(f'offer does not match session: {k}')
    if offer.get('agent') != ('ironhold_host' if expected_role=='host' else 'ironhold_client'):
        raise ValueError('invalid agent')
    address=ipv4(offer.get('ip',''))
    port=offer.get('port')
    if not isinstance(port,int) or not 1024<=port<=65535:raise ValueError('invalid peer UDP port')
    if not re.fullmatch('[0-9a-f]{64}',offer.get('endpoint_id','')):
        raise ValueError('invalid endpoint ID')
    return address,port


def new_local(out, session, role, ip,port,bind_ip):
    validate_common(session)
    out=Path(out).expanduser().resolve()
    out.mkdir(parents=True,exist_ok=True)
    out.chmod(0o700)
    if list(out.iterdir()):raise ValueError(f'directory must be empty: {out}')
    ipv4(ip)
    if not isinstance(port,int) or not 1024<=port<=65535:raise ValueError('invalid port')
    # Deliberately reject scripts / development fixture in place of native binary.
    if not DRIVER.is_file() or DRIVER.open('rb').read(4)!=b'\x7fELF':
        raise ValueError('compile real Linux ELF driver first: bash RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh')
    key=out/'endpoint-secret.bin';write_private(key,secrets.token_bytes(32))
    write_private(out/'local-token',secrets.token_urlsafe(36).encode())
    agent='ironhold_host' if role=='host' else 'ironhold_client'
    peer='ironhold_client' if role=='host' else 'ironhold_host'
    # Identity command validates session and key_file, but not peer_endpoint_id.
    cfg={'role':role,'room':session['room'],'mode':session['mode'],
         'session_id':session['session_id'],'local_agent':agent,'peer_agent':peer,
         'peer_endpoint_id':'PENDING_IDENTITY','peer_ip':'127.0.0.1:12345',
         'bind_ip':f'{bind_ip}:{port}', 'key_file':str(key),
         'content_sha256':session['content_sha256'],'expires_unix':session['expires_unix']}
    write_private(out/'config.pending.json',cfg)
    env={**os.environ,'IRONHOLD_MOQ_CONFIG':str(out/'config.pending.json')}
    ident=subprocess.check_output([str(DRIVER),'identity'],env=env,text=True,timeout=15).strip()
    if not re.fullmatch('[0-9a-f]{64}',ident):raise ValueError('driver gave invalid endpoint ID')
    offer={'kind':'ironhold-peer-offer-v1','role':role,'agent':agent,
           'endpoint_id':ident,'ip':ip,'port':port,
           **{k:session[k] for k in ('session_id','room','mode','content_sha256','expires_unix')}}
    write_public(out/f'{role}.offer.json',offer)
    write_public(out/'session.json',session)
    print(f'{role} offer: {out}/{role}.offer.json')
    print(f'public session manifest: {out}/session.json')
    print('NEVER share endpoint-secret.bin, local-token, config.pending.json or config.json')


def finish(out, peer_offer_path):
    out=Path(out).expanduser().resolve()
    cfg=load(out/'config.pending.json')
    session=load(out/'session.json');validate_common(session)
    peer_role='host' if cfg['role']=='client' else 'client'
    peer=load(peer_offer_path)
    ip,port=check_offer(peer,session,peer_role)
    cfg['peer_endpoint_id']=peer['endpoint_id'];cfg['peer_ip']=f'{ip}:{port}'
    write_private(out/'config.json',cfg)
    print(f'Configuration ready: {out}/config.json')
    print('Both participants should now start RUN_MOQ_47.sh with their own configuration directory.')


def main():
    p=argparse.ArgumentParser(description='Generate separate manually pinned Ironhold MoQ LAN identities')
    commands=p.add_subparsers(dest='cmd',required=True)
    h=commands.add_parser('host',help='create public session and host offer')
    h.add_argument('--dir',required=True);h.add_argument('--ip',required=True);h.add_argument('--port',type=int,default=47443)
    h.add_argument('--bind-ip',help='default: --ip');h.add_argument('--room',default='ironhold45')
    h.add_argument('--mode',choices=('coop','pvp'),default='coop');h.add_argument('--minutes',type=int,default=60)
    c=commands.add_parser('client',help='use host public session, generate independent client identity')
    c.add_argument('--dir',required=True);c.add_argument('--session',required=True)
    c.add_argument('--ip',required=True);c.add_argument('--port',type=int,default=47444)
    c.add_argument('--bind-ip',help='default: --ip')
    f=commands.add_parser('finish',help='pin other participant public offer')
    f.add_argument('--dir',required=True);f.add_argument('--peer-offer',required=True)
    a=p.parse_args()
    if a.cmd=='host':
        if not SAFE.fullmatch(a.room) or not 1<=a.minutes<=120:raise ValueError('invalid room or time limit')
        session={'kind':'ironhold-manual-pinned-lan-v1','room':a.room,'mode':a.mode,
                 'session_id':secrets.token_hex(12),
                 'content_sha256':hashlib.sha256(INDEX.read_bytes()).hexdigest(),
                 'expires_unix':int(time.time())+a.minutes*60}
        new_local(a.dir,session,'host',ipv4(a.ip),a.port,a.bind_ip or a.ip)
    elif a.cmd=='client':new_local(a.dir,load(a.session),'client',ipv4(a.ip),a.port,a.bind_ip or a.ip)
    else:finish(a.dir,a.peer_offer)

if __name__=='__main__':
    try:main()
    except (ValueError,FileNotFoundError,subprocess.CalledProcessError) as e:
        raise SystemExit(f'IRONHOLD SESSION ERROR: {e}')
