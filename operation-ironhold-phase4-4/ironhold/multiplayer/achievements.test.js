'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ACHIEVEMENTS,MODES,progress,validRecord,Progress}=require('./achievements.js'),{SKINS}=require('./gun-skins.js');
const row=(mode,won=0,lost=0,kills=0,drew=0)=>({mode,won,drew,lost,kills});
/* the answer of get_record in holochain/records */
const record=(...modes)=>({modes,cut_short:0,disputed:0,unconfirmed:0,missing_reports:0});
const open=r=>ACHIEVEMENTS.map(a=>a.skin).filter(id=>progress(id,r).open);
test('every skin but the plain gun has one achievement',()=>{
  assert.deepEqual(ACHIEVEMENTS.map(a=>a.skin).sort(),SKINS.slice(1).map(s=>s.id).sort());
  assert.ok(ACHIEVEMENTS.every(a=>a.need>0&&a.task&&a.name));assert.ok(progress('none',record()).open);
});
test('a new player has none, and each step opens the right skins',()=>{
  assert.deepEqual(open(record()),[]);
  assert.deepEqual(open(record(row('duel',0,1))),['thicket'],'losing counts as finishing');
  assert.deepEqual(open(record(row('duel',5,5,149))),['thicket','dune','shard']);
  assert.deepEqual(progress('ember',record(row('duel',5,5,149))),{done:149,need:150,open:false});
  assert.ok(open(record(row('duel',0,1,150))).includes('ember'));
  assert.ok(!open(record(row('teams',0,1,900))).includes('ember'),'kills in team matches open nothing');
  assert.ok(open(record(row('coop',3))).includes('whiteout'));assert.ok(!open(record(row('coop',0,3))).includes('whiteout'));
  assert.ok(open(record(...MODES.map(m=>row(m,0,0,0,1)))).includes('ridgeline'));
  assert.deepEqual(open(record(...MODES.map(m=>row(m,10,0,150)))),ACHIEVEMENTS.map(a=>a.skin));
});
test('a broken record is refused',()=>{
  for(const bad of [null,{},{modes:'x'},{modes:[null]},record(row('No such mode')),record({...row('duel'),won:-1}),record(row('duel'),row('duel'))])assert.equal(validRecord(bad),false);
  assert.ok(validRecord(record()));assert.ok(validRecord(record({...row('survival'),kind:'together',finished:2})));
});
test('without match records every skin is open',async()=>{
  const p=new Progress();assert.equal(p.locks,false);assert.ok(p.of('gilt').open);assert.equal(await p.refresh(),false);p.afterMatch();
});
test('with records: locked, then opened and announced once, and kept for next time',async()=>{
  const kept={},store={getItem:k=>kept[k]??null,setItem:(k,v)=>{kept[k]=v;}},news=[];
  let now=record(row('duel',4,0,20));const p=new Progress({read:async()=>now,store,change:n=>news.push(n)});
  assert.ok(p.locks&&!p.of('thicket').open);
  await p.refresh();assert.ok(p.of('thicket').open);assert.deepEqual(news,[[]],'old ones are not announced');
  now=record(row('duel',5,0,25));await p.refresh();await p.refresh();assert.deepEqual(news,[[],['shard'],[]]);
  const next=new Progress({read:async()=>{throw Error('not ready');},store});
  assert.ok(next.of('shard').open);assert.equal(await next.refresh(),false);assert.ok(next.of('shard').open);
  now={modes:'nonsense'};assert.equal(await p.refresh(),false);assert.ok(p.of('shard').open);
});
test('after a match it keeps looking for about a minute, as reports arrive late',()=>{
  const waits=[];let reads=0;const p=new Progress({read:async()=>{reads++;return record();},wait:(f,ms)=>{waits.push(ms);f();}});
  p.afterMatch();const total=waits.reduce((a,b)=>a+b,0);assert.equal(reads,8);assert.ok(total>45e3&&total<120e3,String(total));
});
