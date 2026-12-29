#!/usr/bin/env node
/* TEST FIXTURE ONLY. This is NOT MoQ/QUIC: stdout/stdin exercise the sidecar API.
 * NEVER ship this program as a gameplay driver. */
'use strict';
const role=process.env.IRONHOLD_ROLE,room=process.env.IRONHOLD_ROOM,mode=process.env.IRONHOLD_MODE;
const session_id='test_only_session';
process.stdout.write(JSON.stringify({kind:'ready',transport:'moq-ietf-draft14',room,mode,role,session_id,
 peer_verified:true,admission_verified:true})+'\n');
let str='';process.stdin.setEncoding('utf8');
process.stdin.on('data',b=>{str+=b;let i;while((i=str.indexOf('\n'))>=0){let line=str.slice(0,i);str=str.slice(i+1);
  try{const e=JSON.parse(line);if(e.kind!=='publish')continue;
   const p=e.packet;
   // For testing, echo back as the opposite role with legal message only.
   const opposite=role==='host'?'client':'host';
   const msg={type:'ping',room,mode,role:opposite,nonce:3};
   const x={...p,role:opposite,track:p.track.replace('/'+role+'/','/'+opposite+'/').replace('/events','/control'),
    payload:JSON.stringify(msg)};
   process.stdout.write(JSON.stringify({kind:'received',packet:x,session_id,peer_verified:true})+'\n');
  }catch{}
 }});
