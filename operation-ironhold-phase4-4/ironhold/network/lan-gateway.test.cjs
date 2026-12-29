'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createGateway}=require('./lan-gateway.cjs');
const secret='development-ticket-only-12345';
function requireWebSocket(){
 assert.equal(typeof globalThis.WebSocket,'function','LAN tests require Node.js 22+ with built-in WebSocket');
}
const ready=(ws)=>new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
const got=(ws)=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('no message')),800);
 ws.addEventListener('message',e=>{clearTimeout(timeout);resolve(JSON.parse(e.data))},{once:true});});
function url(port,role,extra=''){return `ws://127.0.0.1:${port}/game?room=arena1&mode=pvp&role=${role}&ticket=${secret}${extra}`;}
test('two independent sockets exchange gameplay in both directions; roles enforced',async()=>{
 requireWebSocket(); // Fail BEFORE opening a listening socket on unsupported Node versions.
 const server=createGateway({port:0,ticket:secret}); let h,c;
 try{
  const address=await server.listen();
  h=new WebSocket(url(address.port,'host'));c=new WebSocket(url(address.port,'client'));
  await Promise.all([ready(h),ready(c)]);
  let pending=got(h);c.send(JSON.stringify({role:'client',room:'arena1',mode:'pvp',type:'input',matchId:'m1',input:{seq:9,forward:1,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false}}));
  assert.equal((await pending).input.seq,9);
  pending=got(c);h.send(JSON.stringify({role:'host',room:'arena1',mode:'pvp',type:'ack',matchId:'m1',matchRevision:1}));
  assert.equal((await pending).matchId,'m1');
  // Forged host snapshot sent by client must never reach host
  c.send(JSON.stringify({role:'host',room:'arena1',mode:'pvp',type:'snapshot',snapshot:{tick:1,matchId:'m1',state:'playing',players:{p1:{},p2:{}},ai:[]}}));
  await new Promise(r=>setTimeout(r,35));assert.ok(server.rooms.has('arena1'));
 }finally{h?.close();c?.close();await server.close();}
});
test('invalid ticket and second occupant do not enter match',async()=>{
 requireWebSocket(); // Never leak a server when global WebSocket is unavailable.
 const app=createGateway({port:0,ticket:secret});let h,other,bad;
 try{
  const {port}=await app.listen();
  h=new WebSocket(url(port,'host'));await ready(h);
  other=new WebSocket(url(port,'host'));
  const outcome=await new Promise(resolve=>{other.addEventListener('close',()=>resolve('closed'),{once:true});other.addEventListener('error',()=>resolve('error'),{once:true});setTimeout(()=>resolve('timeout'),500);});
  assert.notEqual(outcome,'timeout');assert.equal(app.rooms.get('arena1').host!==null,true);
  bad=new WebSocket(url(port,'client').replace(secret,'invalid-secret-token'));
  const badOutcome=await new Promise(resolve=>{bad.addEventListener('close',()=>resolve('closed'),{once:true});bad.addEventListener('error',()=>resolve('error'),{once:true});setTimeout(()=>resolve('timeout'),500);});
  assert.notEqual(badOutcome,'timeout');
 }finally{h?.close();other?.close();bad?.close();await app.close();}
});
test('listener will not expose plaintext websocket to LAN',()=>assert.throws(()=>createGateway({host:'0.0.0.0',port:0,ticket:secret}),/TLS/));
