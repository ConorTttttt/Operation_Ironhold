#!/usr/bin/env node
/* IPC TEST ONLY. FAKE draft16 readiness, NO QUIC/MoQ. NEVER USE FOR GAMEPLAY. */
'use strict';
// Links up, then hands over many small packets in one write, as after a stall.
const role=process.env.IRONHOLD_ROLE,room=process.env.IRONHOLD_ROOM,mode=process.env.IRONHOLD_MODE,session_id='test_receipt_session';
const say=msg=>process.stdout.write(JSON.stringify(msg)+'\n');
say({kind:'ready',transport:'moq-ietf-draft16',admission_type:'manual-pinned-lan',room,mode,role,session_id,peer_verified:true,admission_verified:true});
process.stdout.write((JSON.stringify({kind:'received',padding:'x'.repeat(900)})+'\n').repeat(200));
process.stdin.resume();
