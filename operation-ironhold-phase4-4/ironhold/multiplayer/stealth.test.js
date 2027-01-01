/* The stealth mission: what guards notice, and how charges, alarms, falling and the way out work. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const T=require('./stealth.js'),logic=require('./mode-stealth.js'),Modes=require('./modes.js'),Arsenal=require('./arsenal.js'),{DuoHost}=require('./duo-core.js');
const {CFG,MISSION}=T,{targets,exit}=MISSION;
const env={ground:()=>0,move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz})};
const guard=(yaw=0)=>({x:0,y:0,z:0,yaw}),mind=()=>T.fresh(MISSION.guards[0].round);
const man=(z,o={})=>({x:0,y:0,z,crouch:false,speed:0,light:0,...o}); // ahead of a guard with yaw 0 when z<0

test('light, distance, crouching and facing decide whether a guard sees you',()=>{
  const far=man(-15),g=guard();
  assert.equal(T.sight(g,far),0,'dark');assert.ok(T.sight(g,{...far,light:1})>0,'lit');
  assert.equal(T.sight(guard(Math.PI),{...far,light:1}),0,'behind him');
  const near=man(-6);assert.ok(T.sight(g,near)>0);assert.equal(T.sight(g,{...near,crouch:true}),0,'crouched in the dark');
  assert.ok(T.sight(g,man(-3))>T.sight(g,near),'closer is faster');
  assert.equal(T.sight(guard(Math.PI),man(-1,{crouch:true})),0,'sneaking up behind him');assert.ok(T.sight(guard(Math.PI),man(-1))>0,'not standing');
});
test('a lamp lights what it shines on, unless something is in the way',()=>{
  const lamp={at:[0,5,0],strength:60},p={x:1,y:1,z:0};
  assert.equal(T.lightAt([lamp],p,()=>true),1);assert.equal(T.lightAt([lamp],p,()=>false),0);
  assert.equal(T.lightAt([{...lamp,dir:[0,1,0],cone:30}],p,()=>true),0,'shines the other way');
});
test('a guard gets surer step by step, and the alarm waits for his call',()=>{
  const g=guard(),m=mind(),p=man(-7,{light:1}),levels=[T.level(m)];let raised=0;
  for(let t=0;t<600&&!raised;t++){if(t%6===0)T.notice(g,m,[p],[],.1);if(T.next(g,m,1/60).raise)raised=t/60;if(levels.at(-1)!==T.level(m))levels.push(T.level(m));}
  assert.deepEqual(levels,[0,1,2,3],levels.join());assert.ok(raised>CFG.call&&raised<6,String(raised));
});
test('out of sight again, he looks around and goes back to his round',()=>{
  const g=guard(),m=mind();for(let i=0;i<4;i++)T.notice(g,m,[man(-7,{light:1})],[],.1);
  T.hears(g,m,man(-4),9);assert.equal(T.level(m),2);
  for(let t=0;t<60*40&&T.level(m);t++){if(t%6===0)T.notice(g,m,[],[],.1);const d=T.next(g,m,1/60);if(d.go){g.x=d.go.x;g.z=d.go.z;}}
  assert.equal(T.level(m),0);assert.equal(m.do,'walk');
});
test('crouched steps are silent, a quiet shot draws him only from close by, and a loud one is the alarm',()=>{
  assert.equal(T.steps({crouch:true,grounded:true,speed:3}),0);assert.ok(T.steps({grounded:true,speed:7})>T.steps({grounded:true,speed:4}));
  const quiet=mind();assert.equal(T.hears(guard(),quiet,man(-12),10.8),false);assert.equal(T.hears(guard(),quiet,man(-10),10.8),true);assert.equal(quiet.do,'look');
  const loud=mind();T.hears(guard(),loud,man(-20),34);assert.equal(loud.do,'call');
});
test('a dead man is found in the light, or right as he falls, but not far off in the dark',()=>{
  const b=man(-7,{age:5});assert.equal(T.notice(guard(),mind(),[],[b],.1),null);
  assert.equal(T.notice(guard(),mind(),[],[{...b,light:1}],.1),'body');assert.equal(T.notice(guard(),mind(),[],[{...b,age:.2}],.1),'body');
});
test('every gun and attachment is as quiet as it can be',()=>{
  const all=[...Array(Arsenal.SLOTS).keys()].map(slot=>[...Array(40).keys()].filter(n=>Arsenal.slotOf(n)===slot&&n<Arsenal.SLOTS+Arsenal.NEW_GUNS.length));
  for(let slot=0;slot<Arsenal.SLOTS;slot++)for(const n of all[slot]){
    const pick=[...Arsenal.DEFAULT];pick[slot]=n;const {guns,kit}=Arsenal.quiet(pick,null);assert.ok(Arsenal.validPick(guns)&&Arsenal.validKit(kit,guns));
    const g=Arsenal.NEW_GUNS[guns[slot]-Arsenal.SLOTS];assert.ok(kit[slot]||g.suppressed||g.noise<=16,'gun '+n+' is quiet');
  }
});
const IDS=['p1','p2'];
function start(ids=IDS){
  const core=new DuoHost({mode:'coop',rules:'stealth',ids,...env,spawnPoints:MISSION.starts,onThrow(){}});
  core.startImmediately();const using=new Set();core.using=id=>using.has(id)&&core.players[id].alive;
  const put=(id,[x,z])=>Object.assign(core.players[id],{x,y:0,z,vx:0,vz:0,grounded:true});
  const run=(n,f)=>{for(let i=0;i<n;i++){f?.();logic.step(core);core.tick++;}};
  const fall=id=>{core.endProtection(id);for(let i=0;i<9&&core.players[id].alive;i++)core.damage(id,500,'ai');assert.equal(core.players[id].alive,false);};
  const charge=(id,i)=>{put(id,targets[i].at);using.add(id);run(155);using.delete(id);};
  return {core,s:core.play,put,run,fall,charge,using};
}
test('a charge takes time, letting go starts it over, and it can be set only once',()=>{
  const {s,put,run,using,charge}=start();put('p1',targets[1].at);using.add('p1');run(100);assert.equal(s.do[0],'p1');
  using.delete('p1');run(1);assert.equal(s.do,undefined);assert.deepEqual(s.c,[0,0,0]);
  charge('p1',1);assert.deepEqual(s.c,[0,1,0]);assert.equal(s.cp,1);run(200,()=>using.add('p1'));assert.equal(s.do,undefined);
});
test('a fallen friend is back with the next charge',()=>{
  const {core,fall,charge}=start();fall('p2');assert.ok(core.players.p2.respawnAt>core.tick);charge('p1',0);
  const back=core.players.p2.respawnAt;assert.ok(back>0&&back<=core.tick+1,'back at once');
});
test('when everyone falls they start again at the last charge, and nothing set is lost',()=>{
  const {core,s,run,fall,charge}=start();charge('p1',2);logic.raise(core);assert.equal(s.n,1);assert.equal(logic.raise(core),false,'one alarm at a time');
  for(const id of IDS)fall(id);assert.equal(logic.allDown(core),true);run(215);
  assert.deepEqual([s.r,s.al,s.h],[1,0,0]);assert.deepEqual(s.c,[0,0,1]);
  for(const id of IDS){const p=core.players[id];assert.equal(p.alive,true);assert.ok(targets[2].back.some(([x,z])=>Math.hypot(p.x-x,p.z-z)<.1),id+' is at the checkpoint');}
});
test('the mission ends when all the charges are set and everyone alive is at the gate',()=>{
  const {core,s,put,run,charge}=start();put('p1',exit.at);put('p2',exit.at);run(5);assert.equal(s.end,0);
  for(const i of [0,1,2])charge('p1',i);put('p2',[0,0]);put('p1',exit.at);run(5);assert.equal(s.end,0);
  put('p2',exit.at);run(2);assert.ok(s.end);assert.equal(logic.over(core),null);run(301);assert.equal(logic.over(core),'escaped');
  assert.equal(logic.harm(core,'p1',50),0);
});
test('the HUD and the news describe each step, and the state stays small',()=>{
  const {core,s,run,put,using}=start(),hud=()=>logic.hud(s,{players:core.players,me:'p1',name:id=>id});
  put('p1',targets[0].at);assert.ok(hud().use);using.add('p1');run(10);assert.ok(hud().bar.k>0);
  const was=JSON.parse(JSON.stringify(s));logic.raise(core);assert.equal(hud().tone,'them');assert.equal(logic.news(was,s)[0].text,'ALARM');
  assert.ok(JSON.stringify(s).length<200);
});
test('the mission is always on the night map, and fits it',()=>{
  const mode=Modes.get('stealth');assert.equal(mode.map,'night');assert.equal(mode.sides,'squad');
  for(const n of [1,2,3,4])assert.ok(MISSION.guards.filter(g=>g.from<=n).length>=8);
  assert.equal(MISSION.guards.length,10);
  // Nobody is seen where they start, whatever the guards' first stops.
  for(const at of MISSION.starts)for(const g of MISSION.guards)for(const stop of g.round)
    assert.equal(T.sight({x:stop.at[0],y:stop.y||0,z:stop.at[1],yaw:stop.face??0},{...at,crouch:true,speed:0,light:0}),0);
});
test('only a better result replaces the best one, kept apart for alone and together',()=>{
  const box={},store={getItem:k=>box[k]??null,setItem:(k,v)=>{box[k]=v;}};
  assert.equal(T.saveBest(store,1,{alarms:1,secs:100}),true);assert.equal(T.saveBest(store,1,{alarms:2,secs:50}),false);
  assert.equal(T.saveBest(store,1,{alarms:0,secs:900}),true);assert.equal(T.readBest(store,2),null);assert.deepEqual(T.readBest(store,1),{alarms:0,secs:900});
});
