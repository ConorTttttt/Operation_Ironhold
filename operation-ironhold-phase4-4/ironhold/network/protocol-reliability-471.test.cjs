'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {encode,parse}=require('./game-wire.cjs');
const {makeSeen,authorizeMatch,isFresh}=require('./moq/contract.cjs');
const fs=require('node:fs'),path=require('node:path');
const room='s7',mode='coop';
const message=(role,type,fields={})=>({role,type,room,mode,...fields});
const cmd=(seq,more={})=>({seq,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,...more});
test('READY must identify one admitted match and one idempotent revision',()=>{
 const ready=message('client','ready',{matchId:'m1',revision:1});
 assert.equal(parse(encode(ready,'client'),'client',room,mode).revision,1);
 for(const changed of [{matchId:undefined},{revision:undefined},{revision:-1},{revision:1.5}])
  assert.throws(()=>encode({...ready,...changed},'client'));
});
test('only versioned host ACKs can authorize an epoch; stale epochs never take over',()=>{
 const ack=message('host','ack',{matchId:'m1',matchRevision:1,readyRevision:1});
 assert.ok(encode(ack,'host'));
 assert.throws(()=>encode({...ack,matchRevision:undefined},'host'));
 const seen=makeSeen();
 assert.equal(isFresh(message('client','input',{matchId:'evil',input:cmd(999)}),seen),false);
 assert.ok(authorizeMatch(seen,ack.matchId,ack.matchRevision));
 assert.equal(isFresh(message('client','input',{matchId:'evil',input:cmd(999)}),seen),false);
 assert.equal(isFresh(message('client','input',{matchId:'m1',input:cmd(1)}),seen),true);
 assert.ok(authorizeMatch(seen,'m2',2));
 assert.equal(isFresh(message('client','input',{matchId:'m1',input:cmd(999)}),seen),false);
 assert.equal(isFresh(message('client','input',{matchId:'m2',input:cmd(1)}),seen),true);
});
test('edge counters are bounded and validated on the wire',()=>{
 assert.ok(encode(message('client','input',{matchId:'m1',input:cmd(4,{jumpPress:2,reloadPress:1})}),'client'));
 for(const bad of [{jumpPress:Infinity},{jumpPress:-1},{jumpPress:7},{reloadPress:'2'},{reloadPress:2.1}])
  assert.throws(()=>encode(message('client','input',{matchId:'m1',input:cmd(4,bad)}),'client'));
});
test('browser handler does not issue READY in response to ACK (prevent feedback loop)',()=>{
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
 const from=html.indexOf("if(m.type==='ack'&&Number.isSafeInteger(m.matchRevision)");
 const to=html.indexOf("if(m.type==='snapshot')applySnapshot",from);
 assert.ok(from>0&&to>from);
 assert.doesNotMatch(html.slice(from,to),/send\('ready'/);
 assert.match(html,/!readyAcked&&matchId&&now-lastReadyRequest>700/);
 assert.match(html,/send\('ready',\{matchId,revision:readyRevision\}\)/);
 assert.match(fs.readFileSync(path.resolve(__dirname,'../multiplayer/host-match.js'),'utf8'),/m\.type==='input'&&m\.matchId===this\.matchId&&playing/);
});
