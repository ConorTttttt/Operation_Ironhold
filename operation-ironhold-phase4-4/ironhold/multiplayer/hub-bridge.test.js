'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Hub=require('./hub-bridge.js'),{DuoHost}=require('./duo-core.js'),{compact}=require('./net-snapshot.js');
const json=x=>JSON.parse(JSON.stringify(x));
const head=(type,role,mode='pvp')=>({type,role,room:'r1',mode});
const input=(seq,matchId='m1')=>({...head('input','client'),matchId,input:{seq,forward:1,strafe:0,yaw:.123456789,pitch:.1,sprint:false,
  crouch:false,jump:false,reload:false,ads:false,jumpPress:0,reloadPress:0,weapon:0}});
function snapshot({enemies=0,mode='pvp',matchId='m1',matchRevision=1,ticks=5}={}){
  const h=new DuoHost({mode,move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0});h.startImmediately();
  for(let i=0;i<ticks;i++)h.step();
  const {remote,...world}=h.snapshot();
  return {...head('snapshot','host',mode),snapshot:json(compact({...world,ackSeq:3,matchRevision,time:1,kills:0,matchId,over:false,win:false,
    ai:Array.from({length:enemies},(_,i)=>({x:i+.123,y:0,z:-i-.456,yaw:.7,hp:50,dead:false}))},{exactPlayer:'p2'}))};
}
/** The hub between two games: packets sent before both are connected are lost. */
function hub(){
  const ends=['host','client'].map(role=>({role,packets:[],closed:false,close(){this.closed=true;}}));
  ends.forEach((p,i)=>{p.postMessage=data=>{p.packets.push(data);const copy=structuredClone(data);ends[1-i].onmessage?.({data:copy});};
    p.say=data=>p.onmessage({data});});
  const [host,client]=ends,open=port=>Hub.connect({port,room:'r1',mode:'pvp',role:port.role});
  const sides={host,client,a:open(host),b:open(client),got:{a:[],b:[]}};
  sides.a.onmessage=e=>sides.got.a.push(e.data);sides.b.onmessage=e=>sides.got.b.push(e.data);
  sides.up=()=>ends.forEach(p=>p.say({event:'state',state:'connected',reason:null}));
  return sides;
}
const ack=(matchId,matchRevision)=>({...head('ack','host'),matchId,matchRevision});

test('snapshots and inputs may be lost and are small; events must arrive',()=>{
  const s=Hub.encode(snapshot()),i=Hub.encode(input(4));
  assert.equal(s.lane,Hub.LOSSY);assert.ok(s.bytes.length<400,String(s.bytes.length));
  assert.equal(i.lane,Hub.LOSSY);assert.ok(i.bytes.length<100,String(i.bytes.length));
  assert.equal(Hub.encode({...head('ping','host'),nonce:1}).lane,Hub.LOSSY);
  for(const m of [{...head('hello','client')},{...head('ready','client'),matchId:'m1',revision:1},ack('m1',1),
    {...head('shot','client'),seq:1,matchId:'m1'},{...head('hit-confirmed','host'),seq:1,shooter:'p2',part:'head',target:'p1'},
    {...head('match-end','host'),matchId:'m1',win:true}]){
    const p=Hub.encode(m);assert.equal(p.lane,Hub.RELIABLE,m.type);
    assert.deepStrictEqual(Hub.decode(p.bytes,m),m);
  }
});
test('a snapshot too big for a lossy packet goes the reliable way, and a huge one is refused',()=>{
  // A field that the packed form has no place for makes it go as text.
  const padded=n=>{const m=snapshot();m.snapshot.extra='x'.repeat(n);return Hub.encode(m);};
  const big=padded(1000);
  assert.ok(big.bytes.length>1024);assert.equal(big.lane,Hub.RELIABLE);
  assert.equal(padded(5000),null);
});
test('damaged, forged and foreign packets are refused without an error',()=>{
  const them={role:'client',room:'r1',mode:'pvp'},good=Hub.encode(input(1)).bytes;
  assert.equal(Hub.decode(good,them).input.seq,1);
  for(let n=0;n<good.length;n++)assert.equal(Hub.decode(good.subarray(0,n),them),null);
  const text=m=>Uint8Array.from([2,...new TextEncoder().encode(JSON.stringify(m))]);
  for(const bad of [text(snapshot()),text({...head('hello','client'),room:'other'}),text({...head('match-end','client'),matchId:'m1'}),
    text(null),Uint8Array.from([9,1,1]),'text',null])assert.equal(Hub.decode(bad,them),null);
});
test('a match runs over the hub: hello waits for the connection, then both sides play',()=>{
  const {a,b,got,client,up}=hub();let ready=0;b.onstatus=e=>{if(e.state==='ready')ready++;};
  b.postMessage(head('hello','client'));b.postMessage(input(1));
  assert.equal(client.packets.length,0);
  up();up();
  assert.equal(ready,1);assert.deepStrictEqual(got.a.map(m=>m.type),['hello']);
  a.postMessage(ack('m1',1));b.postMessage(input(1));a.postMessage(snapshot());
  assert.deepStrictEqual(got.a[1],input(1));assert.deepStrictEqual(got.b[1],snapshot());
});
test('old and foreign states are dropped, also after a rematch',()=>{
  const {a,b,got,up}=hub();up();a.postMessage(ack('m1',1));
  for(const seq of [1,3,2,3])b.postMessage(input(seq));
  assert.deepStrictEqual(got.a.map(m=>m.input.seq),[1,3]);
  a.postMessage(ack('m2',2));
  b.postMessage(input(9,'m1'));b.postMessage(input(1,'m2'));
  assert.deepStrictEqual(got.a.map(m=>m.matchId+m.input.seq),['m11','m13','m21']);
  a.postMessage(snapshot());a.postMessage(snapshot({matchId:'m2',matchRevision:2}));
  assert.deepStrictEqual(got.b.filter(m=>m.type==='snapshot').map(m=>m.snapshot.matchId),['m2']);
});
test('a dropout is left to the game, and only a closed connection ends it',()=>{
  const {b,client,up}=hub();up();const seen=[];b.onstatus=e=>seen.push(e.state);b.onclose=()=>seen.push('closed');
  client.say({event:'state',state:'reconnecting',reason:null});client.say({event:'state',state:'connected',reason:null});
  assert.deepStrictEqual(seen,[]);assert.equal(b.ready,true);
  client.say({event:'state',state:'closed',reason:'gone'});client.say({event:'state',state:'closed',reason:'gone'});
  assert.deepStrictEqual(seen,['closed']);
  const before=client.packets.length;b.postMessage(head('hello','client'));assert.equal(client.packets.length,before);
});
test('the hub connection works in the page and in the background match',()=>{
  const fs=require('node:fs'),path=require('node:path'),read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
  const page=read('../index.html'),worker=read('host-worker.js');
  for(const f of ['compact-codec.js','message-rules.js','hub-bridge.js']){assert.ok(page.includes(`src="multiplayer/${f}"`));assert.ok(worker.includes(`'${f}'`));}
});
