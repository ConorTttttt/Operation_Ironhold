'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),dgram=require('node:dgram');
const {createProber,rank}=require('../quality.cjs');
const P=(id,results)=>({id,key:id,results});
test('the player with the best connections on average hosts',()=>{
  const r=rank([P('p1',{p2:30,p3:80}),P('p2',{p1:31,p3:20}),P('p3',{p1:70})]);
  assert.deepEqual(r.order,['p2','p3','p1']);assert.deepEqual(r.average,{p1:55.5,p2:25.5,p3:50});
});
test('the one player on a bad connection hosts last, though they are slow for everybody',()=>{
  assert.deepEqual(rank([P('p1',{p2:150,p3:160}),P('p2',{p3:2}),P('p3',{})]).order,['p2','p3','p1']);
});
test('a small difference, or no measurements, leaves the first player hosting',()=>{
  assert.deepEqual(rank([P('p1',{p2:5,p3:7}),P('p2',{p3:5}),P('p3',{})]).order,['p1','p2','p3']);
  assert.equal(rank([P('p1',{p2:50,p3:52}),P('p2',{p3:45}),P('p3',{})]).order[0],'p1');
  assert.deepEqual(rank([P('p1',{p2:90}),P('p2',{p1:90}),P('p3',{})]),{order:['p1','p2','p3'],average:null});
});
test('the player everybody can reach goes first',()=>{
  assert.equal(rank([P('p1',{p2:1000,p3:9}),P('p2',{p1:1000,p3:9}),P('p3',{p1:9})]).order[0],'p3');
  assert.equal(rank([P('p1',{p2:200,p3:200}),P('p2',{p3:1000}),P('p3',{})]).order[0],'p1');
});
test('probes measure the round trip and lost packets, and ignore strangers',async()=>{
  // A relay that loses every other packet and holds the rest for 20 ms.
  const key=Buffer.alloc(32,7),port=()=>new Promise(r=>{const s=dgram.createSocket('udp4');s.bind(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
  const [pa,pb,pc,pr]=[await port(),await port(),await port(),await port()],make=(me,port,key)=>createProber({me,key,port,bind:'127.0.0.1'});
  const a=make('a',pa,key),b=make('b',pb,key),c=make('c',pc,Buffer.alloc(32,8)),relay=dgram.createSocket('udp4');let n=0;
  relay.on('message',(d,at)=>{if(at.port===pa){if(n++%2)setTimeout(()=>relay.send(d,pb,'127.0.0.1'),20);}else relay.send(d,pa,'127.0.0.1');});
  await new Promise(r=>relay.bind(pr,'127.0.0.1',r));
  for(const x of [a,b,c])assert.equal(await x.listening,true);
  a.setPeers([{key:'b',ip:'127.0.0.1',port:pr},{key:'c',ip:'127.0.0.1',port:pc}]);b.setPeers([{key:'a',ip:'127.0.0.1',port:pa}]);c.setPeers([{key:'a',ip:'127.0.0.1',port:pa}]);
  assert.deepEqual(a.results(),{});await new Promise(r=>setTimeout(r,3300));
  const ra=a.results(),rb=b.results();for(const x of [a,b,c])x.close();relay.close();
  assert.ok(ra.b>120&&ra.b<230,'loss and delay '+ra.b);assert.ok(rb.a<15,'direct '+rb.a);assert.equal(ra.c,1000);
});
