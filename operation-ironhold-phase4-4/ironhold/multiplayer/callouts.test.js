'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {QUICK_MS,Runs,Standing,Rival}=require('./callouts.js');
test('kills in quick succession are called out, and slow ones are not',()=>{
  const r=new Runs();a.equal(r.kill('p1','p2',0),null);
  a.equal(r.kill('p1','p3',QUICK_MS).title,'DOUBLE KILL');
  const c=r.kill('p1','p2',QUICK_MS+1);a.equal(c.title,'TRIPLE KILL');a.equal(c.detail,'3 KILLS IN A ROW');
  a.equal(r.kill('p1','p2',QUICK_MS*3),null);
});
test('a run ends with a death, whoever caused it',()=>{
  const r=new Runs(),slow=(n,t)=>r.kill('p1','p2',(n+t)*10000);
  slow(1,0);slow(2,0);a.equal(slow(3,0).title,'3 KILLS IN A ROW');slow(4,0);a.equal(slow(5,0).run,5);
  r.kill('p2','p1',60000);a.equal(slow(1,10),null);slow(2,10);a.equal(slow(3,10).run,3);
  r.died('p1');a.equal(slow(1,20),null);a.equal(slow(2,20),null);
  a.equal(r.kill('p1','p1',400000),null);a.equal(r.by.p1,undefined);
});
test('soldiers of the computer take more',()=>{
  const r=new Runs(),out=[];for(let i=1;i<=20;i++)out.push(r.kill('p1','ai-1',i*10000,true)?.run||0);
  a.deepEqual(out.flatMap((n,i)=>n?[i+1]:[]),[10,20]);
});
test('the last one standing is called once a round, only when others have fallen',()=>{
  const s=new Standing();a.equal(s.update(1,['p1','p2'],['p3','p4']),null);
  a.deepEqual(s.update(1,['p1'],['p3','p4']),{last:'p1'});a.equal(s.update(1,['p1'],['p3','p4']),null);
  a.deepEqual(s.update(1,['p1'],['p4']),{foe:'p4'});
  a.equal(s.update(2,['p1','p2'],['p3','p4']),null);a.equal(s.update(2,['p1'],[]),null,'the round is won');
  const one=new Standing();one.update(0,['p1']);a.equal(one.update(0,['p1']),null,'alone from the start');
  const wave=new Standing();wave.update(0,['p1','p2']);a.ok(wave.update(0,['p2']));wave.update(0,['p1','p2']);a.deepEqual(wave.update(0,['p1']),{last:'p1'},'and again after a wave');
});
test('quick kills are counted, from one',()=>{
  const r=new Runs();a.equal(r.quick('p1'),1);r.kill('p1','p2',0);a.equal(r.quick('p1'),1);
  r.kill('p1','p3',1000);r.kill('p1','p2',2000);a.equal(r.quick('p1'),3);r.kill('p1','p2',9000);a.equal(r.quick('p1'),1);
});
test('the rival is the last enemy to kill you, until you get them back',()=>{
  const r=new Rival(),friend=id=>id==='p4',kill=(by,target)=>{r.kill('p1',by,target,friend);return r.id;};
  a.equal(kill('p2','p3'),null);a.equal(kill('p2','p1'),'p2');a.equal(kill('p1','p3'),'p2');a.equal(kill('p3','p2'),'p2','someone else got them');
  a.equal(kill('p3','p1'),'p3');a.equal(kill('p1','p1'),'p3','your own grenade');a.equal(kill(null,'p1'),'p3');a.equal(kill('p4','p1'),'p3');
  a.equal(kill('p1','p3'),null);
});
test('two kills with one bullet are a collateral, two with two shots are not',()=>{
  const assert=require('node:assert/strict'),{Runs}=require('./callouts.js'),r=new Runs();
  assert.equal(r.kill('a','b',0,false,7),null);
  const c=r.kill('a','c',5,false,7);assert.equal(c.title,'COLLATERAL');assert.equal(c.one,2);assert.equal(c.detail,'');
  assert.equal(r.kill('a','d',10,false,7).title,'COLLATERAL x3');
  assert.equal(r.kill('a','e',20,false,8).title,'QUAD KILL');
  const s=new Runs();s.kill('a','ai-1',0,true,3);assert.equal(s.kill('a','ai-2',1,true,3).title,'COLLATERAL');
  const g=new Runs();g.kill('a','b',0);assert.equal(g.kill('a','c',1).title,'DOUBLE KILL','a grenade or a shotgun');
  const w=new Runs().kill('a','b',0,false,1,true);assert.deepEqual([w.wall,w.title],[true,'THROUGH COVER']);
});
