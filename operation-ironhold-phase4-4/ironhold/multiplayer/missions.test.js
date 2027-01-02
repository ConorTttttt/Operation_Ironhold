/* The campaign: what guards notice, and how targets, alarms, holding a place, falling and the way out work. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const T=require('./stealth.js'),Missions=require('./missions.js'),all=require('./mode-mission.js'),Maps=require('./maps.js'),Modes=require('./modes.js'),Arsenal=require('./arsenal.js'),{DuoHost}=require('./duo-core.js');
const {CFG}=T,MISSION=Missions.get('stealth'),logic=all.stealth,{targets,exit}=MISSION;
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
  const guns=[...Array(Arsenal.SLOTS).keys()].map(slot=>[...Array(40).keys()].filter(n=>Arsenal.slotOf(n)===slot&&n<Arsenal.SLOTS+Arsenal.NEW_GUNS.length));
  for(let slot=0;slot<Arsenal.SLOTS;slot++)for(const n of guns[slot]){
    const pick=[...Arsenal.DEFAULT];pick[slot]=n;const {guns:own,kit}=Arsenal.quiet(pick,null);assert.ok(Arsenal.validPick(own)&&Arsenal.validKit(kit,own));
    const g=Arsenal.NEW_GUNS[own[slot]-Arsenal.SLOTS];assert.ok(kit[slot]||g.suppressed||g.noise<=16,'gun '+n+' is quiet');
  }
});
const IDS=['p1','p2'];
function start(ids=IDS,id='stealth'){
  const {targets,starts}=Missions.get(id),logic=all[id];
  const core=new DuoHost({mode:'coop',rules:id,ids,...env,spawnPoints:starts,onThrow(){}});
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
test('every mission is complete, on a map of its own, and has a line in the list of modes',()=>{
  for(const m of Missions.LIST){
    const mode=Modes.get(m.id);assert.equal(mode.map,m.map);assert.equal(mode.rules,m.id);assert.equal(mode.sides,'squad');assert.equal(!!mode.play.quiet,!!m.quiet);assert.ok(Maps.has(m.map));
    for(const step of new Set(m.guards.map(g=>g.step||0))){const list=m.guards.filter(g=>(g.step||0)===step);assert.ok(list.length<=10);assert.ok(list.filter(g=>g.from===1).length>=(step>5?4:6));}assert.equal(m.starts.length,4);assert.ok(m.brief&&m.title);
    const steps=m.targets.map(t=>t.step);assert.deepEqual([...new Set(steps)],[...Array(Math.max(...steps)+1).keys()],'no step is missing');
    for(const t of m.targets){assert.equal(t.back.length,4);assert.ok({hold:()=>t.secs>0,kill:()=>t.who.length,reach:()=>t.at,use:()=>t.words.task}[t.do]?.()??t.charge.length===3);}
    assert.ok(m.exit||m.targets.at(-1).do==='hold','it has to end somewhere');
  }
  assert.equal(Missions.next('raid').id,'stealth');assert.equal(Missions.next(Missions.LIST.at(-1).id),null);
});
test('nobody at the start of a quiet mission is in any guard\u2019s view',()=>{
  for(const at of MISSION.starts)for(const g of MISSION.guards)for(const stop of g.round)
    assert.equal(T.sight({x:stop.at[0],y:stop.y||0,z:stop.at[1],yaw:stop.face??0},{...at,crouch:true,speed:0,light:0}),0);
});
test('the next step opens when the one before is done, and holding a place ends the mission',()=>{
  const g=start(IDS,'raid'),{core,s,put,charge}=g,raid=Missions.get('raid'),own=all.raid;
  const go=n=>{for(let i=0;i<n;i++){own.step(core);core.tick++;}},hud=()=>own.hud(s,{players:core.players,me:'p1',name:id=>id});
  const plant=i=>{put('p1',raid.targets[i].at);g.using.add('p1');go(155);g.using.delete('p1');};
  put('p1',raid.targets[3].at);go(200);assert.equal(s.hd,0,'not open yet');assert.equal(hud().marks.filter(m=>/^target/.test(m.key)).length,3);
  for(const i of [2,0,1])plant(i);assert.deepEqual(s.c,[1,1,1,0]);assert.match(hud().line,/SOUTH GATE/);
  go(5);assert.ok(s.al,'they all come');assert.equal(own.loud(core),true);own.calm(core);assert.ok(s.al,'and don\u2019t give up');
  put('p1',[20,-20]);put('p2',[20,-20]);go(300);assert.equal(s.hd,0);
  put('p2',raid.targets[3].at);go(1800);assert.equal(s.end,0);assert.ok(hud().bar.k>.45);go(1900);assert.ok(s.end);
});
test('blowing up the plant room wakes everyone, which doesn\u2019t count as being found out',()=>{
  const g=start(IDS,'papers'),{core,s,put}=g,papers=Missions.get('papers'),own=all.papers;
  const does=(i,n)=>{put('p1',papers.targets[i].at);g.using.add('p1');for(let k=0;k<n;k++){own.step(core);core.tick++;}g.using.delete('p1');};
  does(0,95);does(1,95);assert.deepEqual(s.c,[1,1,0,0],'taking is quicker');assert.equal(s.al,0);assert.equal(own.loud(core),false);
  const was=JSON.parse(JSON.stringify(s));does(2,155);assert.ok(s.al);assert.equal(s.n,0);assert.ok(own.news(was,s).some(n=>n.sound==='siren'));
});
test('the level is a word in the room, and doesn\u2019t change the map',()=>{
  for(const level of ['easy','hard'])for(const map of ['yard','night']){const room=Maps.roomFor(map,Missions.word(level)+'match-1a2b');assert.equal(Missions.levelOf(room),level);assert.equal(Maps.mapOf(room),map);}
  assert.equal(Missions.levelOf('night-match-1a2b'),'normal');assert.equal(Missions.levelOf(null),'normal');
  const time=level=>{const g=guard(),m=T.fresh(MISSION.guards[0].round,0,Missions.LEVELS[level]);for(let t=0;t<900;t++){if(t%6===0)T.notice(g,m,[man(-5)],[],.1);if(T.next(g,m,1/60).raise)return t;}return 900;};
  assert.ok(time('easy')>time('normal')&&time('normal')>time('hard'));
});
/* ---- a mission one travels through ---- */
const journey=()=>{
  const g=start(IDS,'rescue'),{core,s,put,using}=g,m=Missions.get('rescue'),own=all.rescue,go=n=>{for(let i=0;i<n;i++){own.step(core);core.tick++;}};
  const both=at=>{for(const id of IDS)put(id,at);},does=(i,n=215)=>{put('p1',m.targets[i].at);using.add('p1');go(n);using.delete('p1');};
  const to=i=>{for(let k=0;k<i;k++){const t=m.targets[k];if(t.do==='kill'){s.dn='1100000000';go(1);}else if(t.do==='reach'){both(t.at);go(1);}else does(k);}};
  return {...g,m,own,go,both,does,to,hud:()=>own.hud(s,{players:core.players,me:'p1',name:id=>id})};
};
test('a journey: each task opens the next, snipers have to be dead and everyone has to be there',()=>{
  const {s,m,go,both,put,does,hud}=journey();does(2);assert.equal(s.c[2],0,'not yet');does(0);assert.equal(s.c[0],1);
  s.dn='1000000000';go(5);assert.equal(s.c[1],0);assert.deepEqual(hud().marks.filter(k=>/^foe/.test(k.key)).map(k=>k.player),['ai-1']);
  s.dn='1100000000';go(1);assert.equal(s.c[1],1);does(2);assert.equal(s.c[2],1);
  put('p1',m.targets[3].at);put('p2',[0,13]);go(5);assert.equal(s.c[3],0,'one is still outside');both(m.targets[3].at);go(1);assert.equal(s.c[3],1);assert.match(hud().line,/KEY.*NORTH GATE.*0 OF 2/);
});
test('the hostages have to come too, and one who is hit waits until somebody helps them up',()=>{
  const {core,s,m,own,go,both,put,using,hud,to}=journey();to(6);assert.equal(s.al,0);assert.equal(own.loud(core),false);
  const was=JSON.parse(JSON.stringify(s));put('p1',m.targets[6].at);using.add('p1');go(125);using.delete('p1');assert.equal(s.c[6],1);assert.ok(s.al);assert.equal(s.n,0);
  assert.ok(own.news(was,s).some(n=>n.sound==='boom'&&n.at[2]<-40),'the gate is blown in');
  both(m.targets[7].at);go(5);assert.equal(s.c[7],0,'they are still in there');
  s.hs=s.hs.map(([,,y,f])=>[-300,-5500,y,f,1,100]);s.hs[1][4]=2;go(5);assert.equal(s.c[7],0,'one is down');assert.equal(hud().use,'HELP THEM UP');
  using.add('p1');go(160);using.delete('p1');assert.equal(s.hs[1][4],1);go(2);assert.equal(s.c[7],1);
  both(m.targets[8].at);go(60*36);assert.equal(s.c[8],1);both(m.exit.at);go(5);assert.equal(s.end,0);
  s.hs=s.hs.map(h=>[m.exit.at[0]*100,m.exit.at[1]*100,...h.slice(2)]);go(1);assert.ok(s.end);assert.ok(JSON.stringify(s).length<400);
});
test('the radio says each line once its moment comes, and leaves out what is out of date',()=>{
  const {s,own,go,m,put,to}=journey(),said=[];let was=JSON.parse(JSON.stringify(s));const hear=n=>{for(let i=0;i<n;i++){go(1);for(const x of own.news(was,s))if(x.radio)said.push(m.radio.findIndex(l=>l.say===x.radio));was=JSON.parse(JSON.stringify(s));}};
  hear(700);assert.deepEqual(said,[0],'the second waits until someone is near');put('p1',[0,60]);hear(5);assert.deepEqual(said,[0,1]);
  to(4);hear(1200);assert.equal(said.at(-1),6);assert.ok(said.length<7,'some were out of date: '+said);
});
test('hostages follow whoever is nearest, hurry when behind, and can\u2019t be killed',()=>{
  const H=require('./hostages.js'),at={x:0,y:0,z:0},a={id:'a',x:0,y:0,z:6},b={id:'b',x:0,y:0,z:-4};
  assert.equal(H.leader(at,[a,b],null).id,'b');assert.equal(H.leader(at,[a,b],'a').id,'a','not for a small difference');assert.equal(H.leader(at,[],null),null);
  assert.equal(H.pace(2,0),0);assert.ok(H.pace(12,0)>H.pace(6,0)&&H.pace(6,0)>H.pace(4,0));assert.ok(H.pace(2.5,0,true)>0&&H.pace(2.5,0)===0);
  const gun={x:0,y:1.4,z:10},dir={x:0,y:0,z:-1};assert.equal(H.struck(at,gun,dir,40),true);assert.equal(H.struck(at,gun,dir,8),false,'a wall before them');assert.equal(H.struck({x:1,y:0,z:0},gun,dir,40),false);
  const h=[0,0,0,0,H.FREE,100];assert.equal(H.hurt(h,60),false);let n=0;while(!H.hurt(h,60))n++;assert.equal(h[4],H.DOWN);assert.equal(H.hurt(h,60),false);assert.equal(H.hurt([0,0,0,0,H.HELD,100],999),false,'not in their cell');
});
test('only a better result replaces the best one, kept apart by mission, level, and alone or together',()=>{
  const box={},store={getItem:k=>box[k]??null,setItem:(k,v)=>{box[k]=v;}},save=(level,n,faults,secs)=>Missions.saveBest(store,'raid',level,n,{faults,secs});
  assert.equal(Missions.finished(store,'raid'),false);assert.equal(save('easy',1,1,100),true);assert.equal(save('easy',1,2,50),false);assert.equal(save('easy',1,0,900),true);assert.equal(save('hard',1,3,900),true);
  assert.equal(Missions.readBest(store,'raid','easy',2),null);assert.deepEqual(Missions.readBest(store,'raid','easy',1),{faults:0,secs:900});
  assert.equal(Missions.finished(store,'raid'),true);assert.equal(Missions.finished(store,'quay'),false);
});
