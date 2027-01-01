'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Hub=require('./hub-bridge.cjs'),{DuoHost}=require('../multiplayer/duo-core.js'),{compact}=require('../multiplayer/net-snapshot.js');
const json=x=>JSON.parse(JSON.stringify(x));
const head=(type,role,mode='pvp')=>({type,role,room:'r1',mode});
const input=(seq,matchId='m1')=>({...head('input','client'),matchId,input:{seq,forward:1,strafe:0,yaw:.123456789,pitch:.1,sprint:false,
  crouch:false,jump:false,reload:false,ads:false,heal:false,use:false,jumpPress:0,reloadPress:0,throwPress:0,knifePress:0,weapon:0,take:0}});
function snapshot({ids=['p1','p2'],matchId='m1',matchRevision=1,ticks=5}={}){
  const h=new DuoHost({mode:'pvp',ids,move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0});h.startImmediately();
  for(let i=0;i<ticks;i++)h.step();
  const {remote,...world}=h.snapshot();
  return {...head('snapshot','host'),snapshot:json(compact({...world,ackSeq:3,matchRevision,time:1,kills:0,matchId,over:false,win:false,ai:[]},{exactPlayer:'p2'}))};
}
const ack=(matchId,matchRevision)=>({...head('ack','host'),matchId,matchRevision});
const text=m=>Uint8Array.from([2,...new TextEncoder().encode(JSON.stringify(m))]);

/** The relay worker with the hub's ports, and what it says to the page that made it. */
function relay(){
  const said=[],self={postMessage:m=>said.push(m)},port=()=>({sent:[],closed:false,postMessage(m){this.sent.push(m);},close(){this.closed=true;}});
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../hub/relay.js'),'utf8'),{self});
  return {said,port,link(player){const p=port();self.onmessage({data:{type:'link',player},ports:[p]});return p;},
    attach(p){self.onmessage({data:{type:'attach'},ports:p?[p]:[]});return p;}};
}
/** Several games, each behind its own relay, joined as the hub joins them. */
function table(ids,roles){
  const relays=ids.map(relay),wires={};
  ids.forEach((a,i)=>{for(const b of ids)if(b!==a)wires[a+b]=relays[i].link(b);});
  ids.forEach(a=>{for(const b of ids)if(b!==a)wires[a+b].postMessage=data=>wires[b+a].onmessage({data:structuredClone(data)});});
  const open=(id,role=roles[ids.indexOf(id)])=>{
    const ends=[{},{}];ends.forEach((e,i)=>{e.close=()=>{e.gone=ends[1-i].gone=true;};e.postMessage=m=>{if(!e.gone)ends[1-i].onmessage?.({data:m});else ends[i].lost=1;};});
    const queue=[];ends[0].onmessage=e=>queue.push(e);relays[ids.indexOf(id)].attach(ends[1]);
    const c=Hub.connect({port:ends[0],room:'r1',mode:'pvp',role,players:ids.length>2?ids.filter(o=>o!==id):null}),got=[];
    c.onmessage=e=>got.push(e);queue.forEach(e=>ends[0].onmessage(e));
    return Object.assign(c,{got});
  };
  const say=(a,b,state)=>wires[a+b].onmessage({data:{event:'state',state,reason:null}});
  return {open,relays,say,wires,up:()=>{for(const a of ids)for(const b of ids)if(b!==a)say(a,b,'connected');}};
}

test('snapshots and inputs may be lost and are small; events must arrive',()=>{
  const s=Hub.encode(snapshot()),i=Hub.encode(input(4)),four=Hub.encode(snapshot({ids:['p1','p2','p3','p4']}));
  assert.equal(s.lane,Hub.LOSSY);assert.ok(s.bytes.length<400,String(s.bytes.length));
  assert.equal(four.lane,Hub.LOSSY);assert.ok(four.bytes.length<700,String(four.bytes.length));
  assert.equal(i.lane,Hub.LOSSY);assert.ok(i.bytes.length<100,String(i.bytes.length));
  assert.equal(Hub.encode({...head('ping','host'),nonce:1}).lane,Hub.LOSSY);
  for(const m of [{...head('hello','client')},{...head('ready','client'),matchId:'m1',revision:1},ack('m1',1),
    {...head('shot','client'),seq:1,matchId:'m1'},{...head('hit-confirmed','host'),seq:1,shooter:'p2',part:'head',target:'p1'},
    {...head('match-end','host'),matchId:'m1',win:true}]){
    const p=Hub.encode(m);assert.equal(p.lane,Hub.RELIABLE,m.type);
    assert.deepStrictEqual(Hub.decode(p.bytes,m),m);
  }
  assert.deepStrictEqual(Hub.decode(four.bytes,{role:null,room:'r1',mode:'pvp'}),snapshot({ids:['p1','p2','p3','p4']}));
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
  for(const bad of [text(snapshot()),Hub.encode(snapshot()).bytes,text({...head('hello','client'),room:'other'}),text({...head('match-end','client'),matchId:'m1'}),
    text(null),Uint8Array.from([9,1,1]),'text',null])assert.equal(Hub.decode(bad,them),null);
});
test('a duel runs over the hub: hello waits for the connection, then both sides play',()=>{
  const t=table(['p1','p2'],['host','client']),b=t.open('p2');let ready=0;b.onstatus=e=>{if(e.state==='ready')ready++;};
  b.postMessage(head('hello','client'));b.postMessage(input(1));
  t.up();t.up();
  // The host's page opens only now, and still gets what must arrive.
  const a=t.open('p1');
  assert.equal(ready,1);assert.deepStrictEqual(a.got.map(e=>e.data.type),['hello']);assert.equal(a.got[0].from,undefined);
  a.postMessage(ack('m1',1));b.postMessage(input(1));a.postMessage(snapshot());
  assert.deepStrictEqual(a.got[1].data,input(1));assert.deepStrictEqual(b.got[1].data,snapshot());
});
test('old and foreign states are dropped, also after a rematch',()=>{
  const t=table(['p1','p2'],['host','client']),a=t.open('p1'),b=t.open('p2');t.up();a.postMessage(ack('m1',1));
  for(const seq of [1,3,2,3])b.postMessage(input(seq));
  assert.deepStrictEqual(a.got.map(e=>e.data.input.seq),[1,3]);
  a.postMessage(ack('m2',2));
  b.postMessage(input(9,'m1'));b.postMessage(input(1,'m2'));
  assert.deepStrictEqual(a.got.map(e=>e.data.matchId+e.data.input.seq),['m11','m13','m21']);
  a.postMessage(snapshot());a.postMessage(snapshot({matchId:'m2',matchRevision:2}));
  assert.deepStrictEqual(b.got.filter(e=>e.data.type==='snapshot').map(e=>e.data.snapshot.matchId),['m2']);
});
test('with three, every message says who it is from, and another can take over as host',()=>{
  const ids=['p1','p2','p3'],t=table(ids,['host','client','client']),[a,b,c]=ids.map(id=>t.open(id));t.up();
  a.postMessage({...ack('m1',1),you:'p2'},'p2');b.postMessage(input(1),'p1');
  assert.deepStrictEqual(a.got.map(e=>[e.from,e.data.type]),[['p2','input']]);assert.equal(b.got[0].from,'p1');assert.equal(c.got.length,0);
  // p2 becomes the host: its background match takes the connections over from its page.
  const taken=t.open('p2','host');
  taken.postMessage({...ack('m2',2),you:'p3'},'p3');taken.postMessage(snapshot({ids,matchId:'m2',matchRevision:2}),'p3');
  c.postMessage(input(7,'m2'),'p2');
  assert.deepStrictEqual(c.got.map(e=>[e.from,e.data.type]),[['p2','ack'],['p2','snapshot']]);
  assert.deepStrictEqual(taken.got.map(e=>[e.from,e.data.type]),[['p3','input']]);assert.equal(b.got.length,1);
});
test('a dropout is left to the game, and only a closed connection ends it',()=>{
  const t=table(['p1','p2'],['host','client']),b=t.open('p2');t.up();const seen=[];b.onstatus=e=>seen.push(e.state);b.onclose=()=>seen.push('closed');
  t.say('p2','p1','reconnecting');t.say('p2','p1','connected');
  assert.deepStrictEqual(seen,[]);assert.equal(b.ready,true);
  t.say('p2','p1','closed');t.say('p2','p1','closed');
  assert.deepStrictEqual(seen,['closed']);
  const ids=['p1','p2','p3'],three=table(ids,['host','client','client']),c=three.open('p3'),events=[];three.up();c.onstatus=e=>events.push(e);c.onclose=()=>events.push('over');
  three.say('p3','p1','closed');
  assert.deepStrictEqual(events,[{state:'closed',player:'p1'}]);assert.equal(c.ready,true);
});
