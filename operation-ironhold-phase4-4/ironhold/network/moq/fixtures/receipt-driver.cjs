#!/usr/bin/env node
/* IPC TEST ONLY. No QUIC or MoQ. Emits deterministic receipts for a sidecar test. */
'use strict';
const {receiptPacket}=require('../delivery.cjs');
const role=process.env.IRONHOLD_ROLE,room=process.env.IRONHOLD_ROOM,mode=process.env.IRONHOLD_MODE,session_id='test_receipt_session';
const say=msg=>process.stdout.write(JSON.stringify(msg)+'\n');
say({kind:'ready',transport:'moq-ietf-draft14',room,mode,role,session_id,peer_verified:true,admission_verified:true});
let pending='';process.stdin.setEncoding('utf8');process.stdin.on('data',b=>{
 pending+=b;if(pending.length>131072)process.exit(2);
 for(let i;(i=pending.indexOf('\n'))>=0;){const line=pending.slice(0,i);pending=pending.slice(i+1);
  try{const data=JSON.parse(line);if(data.kind==='publish'&&data.packet?.event_id)
    say({kind:'received',packet:receiptPacket(data.packet,role==='host'?'client':'host'),session_id,peer_verified:true});
  }catch{}
 }
});
