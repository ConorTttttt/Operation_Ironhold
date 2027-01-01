'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),net=require('node:net');
const {createSidecar}=require('./sidecar.cjs');
const fixture=path.join(__dirname,'fixtures/mock-driver.cjs');
const sha=crypto.createHash('sha256').update(fs.readFileSync(fixture)).digest('hex');
const token='THIS_IS_A_LOCAL_TEST_TOKEN_123456789';
async function socketTo(port,{origin='http://localhost:8123',room='room1',mode='coop',role='host',tokenValue=token,moving=0}={}){
 return await new Promise((resolve,reject)=>{
 const sock=net.connect({port,host:'127.0.0.1'});let buffer=Buffer.alloc(0);
 const key=crypto.randomBytes(16).toString('base64');
 sock.once('error',reject);sock.on('connect',()=>{
 sock.write(`GET /game?room=${room}&mode=${mode}&role=${role}&token=${tokenValue}${moving?'&moving=1':''} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: ${origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${key}\r\n\r\n`);
 });
 sock.on('data',b=>{buffer=Buffer.concat([buffer,b]);if(buffer.includes('\r\n\r\n')){
 const s=buffer.toString();resolve({socket:sock,accepted:s.startsWith('HTTP/1.1 101'),header:s});sock.removeAllListeners('data');}});
 sock.on('close',()=>{if(!buffer.includes('\r\n\r\n'))resolve({socket:sock,accepted:false});});
 });
}
test('sidecar rejects missing/incorrect native MoQ driver SHA-256',()=>{
 assert.throws(()=>createSidecar({room:'room1',role:'host',mode:'coop',token,driver:fixture,driverSha256:'0'.repeat(64),allowTestFixture:true}),/hash mismatch/);
 assert.throws(()=>createSidecar({room:'room1',role:'host',mode:'coop',token,driver:fixture,allowTestFixture:true}),/SHA256 pin/);
});
test('test fixture is rejected in ordinary production configuration',()=>{
 assert.throws(()=>createSidecar({room:'room1',role:'host',mode:'coop',token,driver:fixture,driverSha256:sha}),/TEST fixture/);
});
test('native driver gateway enforces loopback and browser origin/token',async()=>{
 const sidecar=createSidecar({room:'room1',role:'host',mode:'coop',token,driver:fixture,driverSha256:sha,port:0,allowTestFixture:true});
 try{const addr=await sidecar.listen();
 const denied=await socketTo(addr.port,{tokenValue:'bad'});assert.equal(denied.accepted,false);denied.socket.destroy();
 const unicode=await socketTo(addr.port,{tokenValue:'é'.repeat(token.length)});assert.equal(unicode.accepted,false);unicode.socket.destroy();
 const deniedOrigin=await socketTo(addr.port,{origin:'https://attacker.example'});assert.equal(deniedOrigin.accepted,false);deniedOrigin.socket.destroy();
 const good=await socketTo(addr.port);assert.equal(good.accepted,true);good.socket.destroy();
 }finally{await sidecar.close();}
});
test('never accepts a remote listening socket',()=>{
 assert.throws(()=>createSidecar({host:'0.0.0.0',room:'room1',role:'host',mode:'coop',token,driver:fixture,driverSha256:sha}),/configuration/);
});
const receiptFixture=path.join(__dirname,'fixtures/receipt-driver.cjs');
const receiptHash=crypto.createHash('sha256').update(fs.readFileSync(receiptFixture)).digest('hex');
function maskedText(payload){
 const raw=Buffer.from(payload),mask=crypto.randomBytes(4);
 const header=raw.length<126?Buffer.from([0x81,0x80|raw.length]):Buffer.from([0x81,0xfe,(raw.length>>8)&255,raw.length&255]);
 const masked=Buffer.from(raw);for(let i=0;i<masked.length;i++)masked[i]^=mask[i%4];
 return Buffer.concat([header,mask,masked]);
}
test('real sidecar child IPC wires event to receipt and clears outstanding delivery',async()=>{
 const sidecar=createSidecar({room:'room1',role:'client',mode:'coop',token,driver:receiptFixture,driverSha256:receiptHash,port:0,allowTestFixture:true});
 let socket;
 try{
  const addr=await sidecar.listen();
  // The fixture emits ready on stdout. Probe the sidecar state rather than
  // asserting the literal test driver's fake verification is trustworthy.
  for(let i=0;i<100&&!sidecar.stats().ready;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(sidecar.stats().ready,true);
  const link=await socketTo(addr.port,{role:'client'});socket=link.socket;assert.equal(link.accepted,true);
  socket.write(maskedText(JSON.stringify({room:'room1',mode:'coop',role:'client',type:'shot',matchId:'m1',seq:7})));
  for(let i=0;i<100&&!sidecar.stats().pendingEvents;i++)await new Promise(r=>setTimeout(r,5));
  for(let i=0;i<100&&sidecar.stats().pendingEvents;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(sidecar.stats().pendingEvents,0);
  assert.equal(sidecar.stats().eventsQueued,1);
  assert.equal(sidecar.stats().eventsAcked,1);
  assert.equal(sidecar.stats().rejected,0);
 }finally{socket?.destroy();await sidecar.close();}
});
test('a player whose game opens late does not end the session',async()=>{
 const silent=path.join(__dirname,'fixtures/silent-driver.cjs'),realNow=Date.now;
 const sidecar=createSidecar({room:'room1',role:'client',mode:'pvp',token,driver:silent,port:0,allowTestFixture:true,
  driverSha256:crypto.createHash('sha256').update(fs.readFileSync(silent)).digest('hex'),
  moqDialect:'moq-ietf-draft16',admissionType:'manual-pinned-lan',env:{...process.env,IRONHOLD_ALLOW_MANUAL_LAN:'1'}});
 const until=async f=>{for(let i=0;i<200&&!f();i++)await new Promise(r=>setTimeout(r,10));};
 const hello=maskedText(JSON.stringify({room:'room1',mode:'pvp',role:'client',type:'hello'}));let socket;
 try{
  const addr=await sidecar.listen();await until(()=>sidecar.stats().ready);
  const link=await socketTo(addr.port,{mode:'pvp',role:'client'});socket=link.socket;assert.equal(link.accepted,true);
  socket.write(hello);await until(()=>sidecar.stats().pendingEvents===1);assert.equal(sidecar.stats().pendingEvents,1);
  Date.now=()=>realNow()+60000;await until(()=>sidecar.stats().pendingEvents===0);
  assert.equal(sidecar.stats().eventsLost,1);assert.equal(sidecar.stats().ready,true);
  socket.write(hello);await until(()=>sidecar.stats().eventsQueued===2);assert.equal(sidecar.stats().eventsQueued,2);
 }finally{Date.now=realNow;socket?.destroy();await sidecar.close();}
});
test('a burst of messages after a stall does not close either side',async()=>{
 const burst=path.join(__dirname,'fixtures/burst-driver.cjs');
 const sidecar=createSidecar({room:'room1',role:'client',mode:'pvp',token,driver:burst,port:0,allowTestFixture:true,
  driverSha256:crypto.createHash('sha256').update(fs.readFileSync(burst)).digest('hex'),
  moqDialect:'moq-ietf-draft16',admissionType:'manual-pinned-lan',env:{...process.env,IRONHOLD_ALLOW_MANUAL_LAN:'1'}});
 const until=async f=>{for(let i=0;i<200&&!f();i++)await new Promise(r=>setTimeout(r,10));};let socket;
 try{
  const addr=await sidecar.listen();await until(()=>sidecar.stats().rejected>=200);
  assert.equal(sidecar.stats().ready,true);
  const link=await socketTo(addr.port,{mode:'pvp',role:'client'});socket=link.socket;assert.equal(link.accepted,true);
  let closed=false;socket.on('close',()=>{closed=true;}).on('error',()=>{});
  const ping=maskedText(JSON.stringify({room:'room1',mode:'pvp',role:'client',type:'nonsense',padding:'x'.repeat(900)}));
  socket.write(Buffer.concat(Array(60).fill(ping)));
  socket.write(maskedText(JSON.stringify({room:'room1',mode:'pvp',role:'client',type:'hello'})));
  await until(()=>closed||sidecar.stats().eventsQueued===1);
  assert.equal(closed,false);assert.equal(sidecar.stats().eventsQueued,1);
  // One message that never ends is still refused.
  socket.write(Buffer.from([0x81,0xfe,0xff,0xff,0,0,0,0]));await until(()=>closed);assert.equal(closed,true);
 }finally{socket?.destroy();await sidecar.close();}
});
test('with three players each of the others has their own link',async()=>{
 const mock=path.join(__dirname,'fixtures/receipt-driver-v16.cjs'),options={room:'room1',role:'host',mode:'pvp',token,driver:mock,port:0,allowTestFixture:true,
  driverSha256:crypto.createHash('sha256').update(fs.readFileSync(mock)).digest('hex'),moqDialect:'moq-ietf-draft16',admissionType:'manual-pinned-lan',
  env:{...process.env,IRONHOLD_ALLOW_MANUAL_LAN:'1'}},links=[{id:'p2',role:'host',env:{}},{id:'p3',role:'host',env:{}}];
 for(const bad of [[],[links[0]],[links[1],links[1]],[links[0],{id:'p3',env:{}}],[links[0],{...links[1],id:'p5'}],[...links,...links]])assert.throws(()=>createSidecar({...options,links:bad}),/other players/);
 const sidecar=createSidecar({...options,links}),until=async f=>{for(let i=0;i<200&&!f();i++)await new Promise(r=>setTimeout(r,10));};let socket;
 try{
  const addr=await sidecar.listen();await until(()=>sidecar.stats().ready);
  const link=await socketTo(addr.port,{mode:'pvp'});socket=link.socket;assert.equal(link.accepted,true);
  assert.match(link.header,/p2\{"kind":"moq-status"/);
  const ack=JSON.stringify({room:'room1',mode:'pvp',role:'host',type:'ack',matchId:'m1',matchRevision:1,you:'p3'});
  socket.write(maskedText('p3'+ack));await until(()=>sidecar.stats().eventsAcked===1);assert.equal(sidecar.stats().eventsAcked,1);
  // The same match is new to the other link, and a message for nobody goes nowhere.
  socket.write(maskedText('p2'+ack));await until(()=>sidecar.stats().eventsAcked===2);assert.equal(sidecar.stats().eventsAcked,2);
  for(const x of [ack,'p4'+ack,'p1'+ack])socket.write(maskedText(x));
  await until(()=>sidecar.stats().rejected===3);assert.equal(sidecar.stats().rejected,3);assert.equal(sidecar.stats().eventsQueued,2);
  // This player can also follow another host: then what a joining player sends goes the same way.
  for(const m of [{role:'client',type:'hello'},{role:'client',type:'peer',host:'p3',epoch:7,hears:['p3']}])socket.write(maskedText('p3'+JSON.stringify({room:'room1',mode:'pvp',...m})));
  await until(()=>sidecar.stats().eventsAcked===3);assert.equal(sidecar.stats().eventsAcked,3);assert.equal(sidecar.stats().rejected,3);
  // When hosting moves to the worker, its connection takes the place of the page's. Nothing else may.
  const second=await socketTo(addr.port,{mode:'pvp'});assert.equal(second.accepted,false);second.socket.destroy();
  const moved=await socketTo(addr.port,{mode:'pvp',moving:1});assert.equal(moved.accepted,true);assert.match(moved.header,/p2\{"kind":"moq-status"/);
  await until(()=>socket.destroyed);assert.equal(socket.destroyed,true);socket=moved.socket;
 }finally{socket?.destroy();await sidecar.close();}
});
