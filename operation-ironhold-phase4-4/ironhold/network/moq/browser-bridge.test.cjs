'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../../multiplayer/moq-bridge.js'),'utf8');
function mockBrowser(){let socket;class WS{
 static OPEN=1;
 static CONNECTING=0;
 constructor(url){socket=this;this.url=url;this.readyState=0;this.sent=[];}
 send(s){this.sent.push(JSON.parse(s));}
 close(){this.readyState=3;this.onclose?.();}
 }const ctx={window:{},WebSocket:WS,URL,console};vm.runInNewContext(script,ctx);return {api:ctx.window.IronholdMoQ,getSocket:()=>socket};}
const opts={role:'client',room:'demo',mode:'coop',token:'a'.repeat(32)};
test('browser route accepts only localhost native sidecars',()=>{
 const {api}=mockBrowser();
 assert.throws(()=>api.connect({...opts,url:'ws://example.org/game'}),/loopback/);
 assert.throws(()=>api.connect({...opts,url:'wss://127.0.0.1:9443/game'}),/loopback/);
 assert.throws(()=>api.connect({...opts,token:'notsecure'}),/parameters/);
});
test('game packets not sent before sidecar confirms authenticated MoQ session',()=>{
 const {api,getSocket}=mockBrowser();const session=api.connect(opts),socket=getSocket();
 assert.equal(socket.sent.length,0);
 session.postMessage({type:'input',room:'demo',mode:'coop',role:'client'});
 session.postMessage({type:'ready',room:'demo',mode:'coop',role:'client'});
 assert.equal(socket.sent.length,0);
 socket.readyState=1;socket.onmessage({data:JSON.stringify({kind:'moq-status',transport:'websocket',room:'demo',mode:'coop',role:'client',state:'ready'})});
 assert.equal(session.ready,false);assert.equal(socket.sent.length,0);
 socket.onmessage({data:JSON.stringify({kind:'moq-status',transport:'moq-ietf-draft14',room:'demo',mode:'coop',role:'client',state:'ready'})});
 assert.equal(session.ready,true);assert.equal(socket.sent.length,1);assert.equal(socket.sent[0].type,'ready');
});
test('client ignores forged host sender and local post roles',()=>{
 const {api,getSocket}=mockBrowser();const session=api.connect(opts),socket=getSocket();let received=0;
 session.onmessage=()=>received++;
 socket.readyState=1;socket.onmessage({data:JSON.stringify({kind:'moq-status',transport:'moq-ietf-draft14',room:'demo',mode:'coop',role:'client',state:'ready'})});
 session.postMessage({type:'ready',role:'host',room:'demo',mode:'coop'});
 assert.equal(socket.sent.length,0);
 socket.onmessage({data:JSON.stringify({type:'ping',role:'client',room:'demo',mode:'coop',nonce:1})});
 socket.onmessage({data:JSON.stringify({type:'ping',role:'host',room:'demo',mode:'coop',nonce:1})});
 assert.equal(received,1);
});
test('browser closes fail-closed with no fallback',()=>{
 const {api,getSocket}=mockBrowser();const session=api.connect(opts),socket=getSocket();
 socket.readyState=1;socket.onmessage({data:JSON.stringify({kind:'moq-status',transport:'moq-ietf-draft14',room:'demo',mode:'coop',role:'client',state:'ready'})});
 assert.equal(session.ready,true);socket.close();assert.equal(session.ready,false);
});
test('a host of three talks to each joining player separately',()=>{
 let socket;class WS{static OPEN=1;constructor(){socket=this;this.readyState=1;this.sent=[];}send(s){this.sent.push(s);}close(){}}
 const ctx={window:{},WebSocket:WS,URL,console};vm.runInNewContext(script,ctx);
 const me={room:'demo',mode:'pvp',role:'host'},got=[],states=[];
 const session=ctx.window.IronholdMoQ.connect({...opts,...me,players:['p1','p2','p3']});
 session.onmessage=e=>got.push([e.from,e.data.nonce]);session.onstatus=e=>states.push([e.player,e.state]);
 const status=(id,state)=>socket.onmessage({data:id+JSON.stringify({kind:'moq-status',transport:'moq-ietf-draft16',...me,state})});
 status('p3','ready');
 session.postMessage({type:'ping',nonce:1,...me},'p2');session.postMessage({type:'ping',nonce:2,...me},'p3');
 session.postMessage({type:'ping',nonce:3,...me});session.postMessage({type:'ping',nonce:4,...me},'p4');
 assert.deepEqual(socket.sent.map(s=>[s.slice(0,2),JSON.parse(s.slice(2)).nonce]),[['p3',2]]);
 for(const id of ['p2','p3','p4',''])socket.onmessage({data:id+JSON.stringify({type:'ping',nonce:5,room:'demo',mode:'pvp',role:'client'})});
 assert.deepEqual(got,[['p2',5],['p3',5]]);
 status('p2','ready');status('p3','error');assert.deepEqual(states,[['p3','ready'],['p2','ready'],['p3','error']]);assert.equal(session.ready,true);
});
