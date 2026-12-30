'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ReliableEvents,eventPacket,receiptPacket,validateReceipt}=require('./delivery.cjs');
const {seal,track}=require('./contract.cjs');
const room='battle',mode='coop',session='session_123';
const msg=(role,type)=>({role,room,mode,type,...(type==='shot'?{matchId:'m1',seq:7}:{})});
const p=()=>seal(msg('client','shot'),'client',room,mode);
const make=({role='client',send=()=>true,now=()=>100,error=()=>{}}={})=>new ReliableEvents({role,room,mode,session,send,now,error});
test('event envelopes bind id and session, keep original game payload intact',()=>{
 const e=eventPacket(p(),session);assert.equal(e.session_id,session);assert.match(e.event_id,/^[a-f0-9]{32}$/);
 assert.equal(e.track,track(room,mode,'client','events'));
 assert.equal(JSON.parse(e.payload).type,'shot');
 assert.notEqual(eventPacket(p(),session).event_id,e.event_id);
});
test('receipts are scoped to the authenticated session and opposing role',()=>{
 const e=eventPacket(p(),session),ack=receiptPacket(e,'host');
 assert.equal(ack.track,track(room,mode,'host','receipts'));
 assert.equal(validateReceipt(ack,'host',room,mode,session),true);
 for(const changed of [{session_id:'wrong'},{role:'client'},{game:'wrong'},{receipt_for:'x'},{track:e.track},{extra:1}])
  assert.equal(validateReceipt({...ack,...changed},'host',room,mode,session),false);
});
test('receiver receives each event once but reissues receipt on retry',()=>{
 const sent=[];const recv=make({role:'host',send:e=>{sent.push(e);return true;}});const e=eventPacket(p(),session);
 assert.deepEqual(recv.receive(e,'client'),{ok:true,duplicate:false});
 assert.deepEqual(recv.receive(e,'client'),{ok:true,duplicate:true});
 assert.equal(sent.length,2);assert.equal(sent[0].receipt_for,e.event_id);
});
test('sender resends unacknowledged critical events and stops when receipt arrives',()=>{
 let t=0;const sent=[];const delivery=make({now:()=>t,send:packet=>{sent.push(packet);return true;}});
 assert.equal(delivery.queue(p()),true);assert.equal(sent.length,1);
 t=299;delivery.tick();assert.equal(sent.length,1);
 t=300;delivery.tick();assert.equal(sent.length,2);assert.equal(sent[0].event_id,sent[1].event_id);
 const receipt=receiptPacket(sent[0],'host');assert.equal(delivery.receipt(receipt,'host'),true);
 t=1000;delivery.tick();assert.equal(sent.length,2);assert.equal(delivery.pending.size,0);
});
test('timeout causes explicit failure, no unbounded accumulation or retries',()=>{
 let t=0,errors=[];const sent=[];const d=make({now:()=>t,error:e=>errors.push(e),send:p=>{sent.push(p);return true;}});
 d.queue(p());for(let i=0;i<40;i++){t+=300;d.tick();}
 assert.equal(errors.length,0,'a 12 s dropout must not close the session');
 for(let i=0;i<60;i++){t+=300;d.tick();}
 assert.ok(sent.length<20,`${sent.length} sends`);assert.equal(errors.length,1);assert.equal(d.pending.size,0);
});
test('peer cannot spoof receipts from other match or session',()=>{
 const sent=[];const d=make({send:p=>{sent.push(p);return true;}});d.queue(p());
 const receipt=receiptPacket(sent[0],'host');
 assert.equal(d.receipt({...receipt,session_id:'different'},'host'),false);
 assert.equal(d.receipt({...receipt,role:'client'},'host'),false);
 assert.equal(d.pending.size,1);
 assert.equal(d.receipt(receipt,'host'),true);
});
test('latest-state messages are never placed in event queue',()=>{
 const d=make();const input=seal({role:'client',room,mode,type:'input',matchId:'m1',input:{seq:1,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false}},'client',room,mode);
 assert.throws(()=>d.queue(input),/not an event/);
});
test('bounded pending queue cannot grow without ACKs',()=>{
 const d=make();for(let i=0;i<64;i++)assert.equal(d.queue(p()),true);
 assert.equal(d.queue(p()),false);assert.equal(d.pending.size,64);
 d.clear();assert.equal(d.pending.size,0);
});
test('event deduplication rejects wrong sessions and malformed event IDs',()=>{
 const d=make({role:'host'}),e=eventPacket(p(),session);
 assert.deepEqual(d.receive({...e,session_id:'forged'},'client'),{ok:false,duplicate:false});
 assert.deepEqual(d.receive({...e,event_id:'abc'},'client'),{ok:false,duplicate:false});
 assert.equal(d.seen.size,0);
});
