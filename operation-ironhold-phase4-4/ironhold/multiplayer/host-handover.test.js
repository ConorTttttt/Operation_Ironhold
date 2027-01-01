'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Council,HANDOVER}=require('./host-handover.js');
/** Everyone's council, with a clock and a list of broken connections. */
function world(n,{order}={}){
  const ids=['p1','p2','p3','p4'].slice(0,n),cut=new Set(),gone=new Set(),log=[];let now=0;
  const c=Object.fromEntries(ids.map(id=>[id,new Council({ids,me:id,order:order||ids,epoch:1})])),away={};
  const ok=(a,b)=>!gone.has(a)&&!gone.has(b)&&!cut.has(a+b)&&!cut.has(b+a);
  const w={c,log,gone,away,cut:(...pairs)=>pairs.forEach(p=>cut.add(p)),heal:()=>cut.clear(),split(a,b){for(const x of a)for(const y of b)cut.add(x+y);},
    hosts:()=>ids.filter(id=>!gone.has(id)&&c[id].host===id),
    run(ms){for(const end=now+ms;now<end;){now+=250;
      for(const id of ids){if(gone.has(id))continue;
        const r=c[id].update(now,away[id]);
        if(r?.lead){c[id].lead(c[id].epoch+1);log.push([id,now]);}else if(r?.follow)c[id].follow(r.follow,r.epoch);
        for(const to of ids)if(to!==id&&ok(id,to))c[to].hear(id,c[id].message(now),now);}}}};
  return w;
}
test('nothing changes while the host can be heard',()=>{const w=world(4);w.run(60000);assert.deepEqual(w.log,[]);});
test('when the host goes, the next in the agreed order takes over once and the rest follow',()=>{
  for(const n of [3,4])for(const order of [['p1','p2','p3'],['p1','p3','p2']]){
    const o=n===4?[...order,'p4']:order,w=world(n,{order:o});w.run(5000);w.gone.add('p1');w.run(10000);
    assert.equal(w.log.length,1);assert.equal(w.log[0][0],o[1]);assert.ok(w.log[0][1]-5000<=HANDOVER.hostMs+750,'took '+(w.log[0][1]-5000));
    for(const id of o.slice(1))assert.equal(w.c[id].host,o[1]);}
});
test('a dropout shorter than the limit changes nothing',()=>{
  const w=world(3);w.run(5000);w.split(['p1'],['p2','p3']);w.run(2250);w.heal();w.run(5000);assert.deepEqual(w.log,[]);
});
test('an old host who comes back follows the new one',()=>{
  const w=world(3);w.run(5000);w.split(['p1'],['p2','p3']);w.run(6000);assert.deepEqual(w.hosts(),['p1','p2']);
  w.heal();w.run(1000);assert.deepEqual(w.hosts(),['p2']);assert.equal(w.c.p1.host,'p2');
});
test('the larger group goes on, and an even split never makes a second match',()=>{
  const w=world(4);w.run(5000);w.split(['p1','p2'],['p3','p4']);w.run(20000);assert.deepEqual(w.log,[]);
  const v=world(4);v.run(5000);v.split(['p1','p4'],['p2','p3']);v.run(20000);assert.deepEqual(v.log,[]);
  const u=world(3);u.run(5000);u.split(['p3'],['p1','p2']);u.run(20000);assert.deepEqual(u.log,[]);assert.deepEqual(u.hosts(),['p1']);
});
test('one broken connection to the host is no reason to change',()=>{
  const w=world(3);w.run(5000);w.cut('p1p2');w.run(20000);assert.deepEqual(w.log,[]);
});
test('a player who can\'t reach enough of the others is passed over',()=>{
  const w=world(4);w.cut('p2p4');w.run(5000);w.gone.add('p1');w.run(8000);
  assert.deepEqual(w.log.map(x=>x[0]),['p3']);assert.equal(w.c.p2.host,'p3');assert.equal(w.c.p4.host,'p3');
});
test('a second host can go too, while more than half of those left remain',()=>{
  const w=world(4);w.run(5000);w.gone.add('p1');w.run(6000);for(const id of ['p2','p3','p4'])w.away[id]=['p1'];
  w.gone.add('p2');w.run(6000);assert.deepEqual(w.log.map(x=>x[0]),['p2','p3']);assert.equal(w.c.p4.host,'p3');
  for(const id of ['p3','p4'])w.away[id]=['p1','p2'];w.gone.add('p3');w.run(20000);assert.equal(w.log.length,2);
});
test('a computer that slept does not take over when it wakes',()=>{
  const w=world(3);w.run(5000);const c=w.c.p2;
  assert.equal(c.update(60000),null);c.hear('p3',{host:'p1',epoch:1,hears:['p2']},60010);assert.equal(c.update(60250),null);
});
test('a host whose game is still loading is waited for, but not for ever',()=>{
  const w=world(3);w.gone.add('p1');w.run(20000);assert.deepEqual(w.log,[]);w.run(10000);assert.deepEqual(w.log.map(x=>x[0]),['p2']);
});
test('a host who closes the game is replaced without waiting to be sure',()=>{
  const w=world(3);w.run(5000);w.gone.add('p1');for(const id of ['p2','p3'])w.c[id].left('p1');
  w.run(1000);assert.deepEqual(w.log.map(x=>x[0]),['p2']);assert.ok(w.log[0][1]<=5750);
});
