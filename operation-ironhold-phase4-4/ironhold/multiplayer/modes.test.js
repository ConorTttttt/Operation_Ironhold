'use strict';
/* The list of modes, what a mode may do to a match, and the three team modes with their own rules. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Modes=require('./modes.js'),{DuoHost,RULES}=require('./duo-core.js'),{HostMatch}=require('./host-match.js');
const {validateMessage}=require('../network/game-wire.cjs'),{pack,unpack}=require('../network/compact-wire.cjs');
const WEAPONS=new Function('return '+fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
const IDS=['p1','p2','p3','p4'],teams={p1:0,p2:0,p3:1,p4:1},flat={move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0};
const zones=[[0,0],[-20,-20],[20,20],[20,-20],[-20,20]].map(([x,z])=>({x,y:0,z})),spawnPoints=[[-22,-22],[-16,-22],[22,22],[16,22],[22,-22],[-22,22],[0,24],[0,-24]].map(([x,z])=>({x,y:0,z,yaw:0}));
const options=(rules,o={})=>({mode:'pvp',rules,ids:IDS,teams,zones,spawnPoints,random:()=>.5,onThrow(){},...flat,...o});
const playing=(rules,o)=>{const c=new DuoHost(options(rules,o));c.startImmediately();return c;};
const put=(c,id,x,z,y=0)=>Object.assign(c.players[id],{x,y,z,vx:0,vz:0,vy:0,grounded:true});
const idle=seq=>({seq,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0});
let seq=0;const hold=(c,id,on=true)=>c.accept({...idle(++seq),use:on,weapon:c.players[id].weapon},id);
const run=(c,n,who=[])=>{for(let i=0;i<n;i++){for(const id of who)hold(c,id);c.step();}};
const view=(c,me='p1')=>({play:c.play,state:c.state,tick:c.tick,left:c.matchTicks,players:c.players,ids:IDS,teams,score:c.score,me,mine:teams[me],name:id=>id.toUpperCase()});
const apart=c=>{put(c,'p1',-27,0);put(c,'p2',-27,4);put(c,'p3',27,0);put(c,'p4',27,4);for(const id of IDS)delete c.players[id].shield;};

test('every mode in the list is complete, and its file is there and loaded by the page',()=>{
  const page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  assert.equal(new Set(Modes.LIST.map(m=>m.id)).size,Modes.LIST.length);
  for(const m of Modes.LIST){
    assert.ok(['pair','teams','ffa','squad'].includes(m.sides)&&m.name&&m.group&&(m.hidden||m.note),m.id);assert.ok(RULES[m.rules],m.id);assert.ok(Modes.RULE_NAMES.includes(m.rules));
    if(!m.play)continue;
    assert.equal(m.rules,m.id);assert.ok(Modes.logic(m.id));assert.ok(page.includes(`multiplayer/mode-${m.file||m.id}.js`),m.id);
  }
  assert.equal(Modes.withRules('duel'),null);assert.equal(Modes.withRules('teams'),null);assert.equal(Modes.withRules('toString'),null);assert.equal(Modes.logic('duel'),null);
});
test('plain matches are as before: kills are the points, and nothing extra is sent',()=>{
  const c=playing('duel');c.score.p1=3;c.score.p2=4;assert.equal(c.sideScore('p1'),7);assert.equal(c.scoreLimit,20);assert.equal('play' in c.snapshot(),false);
  for(const r of ['hold','charge','case']){assert.throws(()=>new DuoHost(options(r,{mode:'coop',teams:null})));}
});
test('traits change speed, health and the gun, until the next life',()=>{
  const c=playing('duel'),p=c.players.p1;c.setTraits('p1',{pace:.5,most:150,only:2});
  assert.equal(p.weapon,2);run(c,40);c.accept({...idle(++seq),weapon:0},'p1');c.step();assert.equal(p.weapon,2);
  for(let i=0;i<60;i++){c.accept({...idle(++seq),forward:1,weapon:2},'p1');c.step();}
  assert.ok(Math.hypot(p.vx,p.vz)<2.6,String(Math.hypot(p.vx,p.vz)));
  delete p.shield;c.damage('p1',500,'p3');run(c,181);assert.ok(p.alive);for(const k of ['pace','most','only'])assert.equal(k in p,false,k);
});
test('hold: a team scores only when the circle is theirs alone, and it moves every minute',()=>{
  const c=playing('hold');apart(c);run(c,10);assert.equal(c.play.who,-1);assert.deepEqual(c.play.t,[0,0]);
  put(c,'p1',1,1);run(c,120);assert.equal(c.play.who,0);assert.equal(c.sideScore('p2'),2);assert.equal(c.sideScore('p3'),0);
  put(c,'p3',-1,0);run(c,60);assert.equal(c.play.who,2);assert.equal(c.sideScore('p1'),2);
  put(c,'p1',-27,0);run(c,60);assert.equal(c.play.who,1);assert.equal(c.sideScore('p4'),1);
  put(c,'p3',0,0,4);run(c,1);assert.equal(c.play.who,-1,'the roof above it does not count');
  apart(c);const was=c.play.at.join();c.tick=c.play.until-1;run(c,1);assert.notEqual(c.play.at.join(),was);
});
test('hold: a hundred points win, and level on time goes on until the next point',()=>{
  const c=playing('hold');apart(c);put(c,'p3',0,0);c.play.t[1]=5999;run(c,1);assert.equal(c.state,'finished');assert.deepEqual(c.leaders(),['p3','p4']);
  const d=playing('hold');apart(d);d.matchTicks=1;run(d,1);assert.ok(d.overtime);assert.equal(d.state,'playing');
  put(d,'p2',d.play.at[0],d.play.at[1]);run(d,60);assert.equal(d.state,'finished');assert.deepEqual(d.leaders(),['p1','p2']);
});
test('charge: planting takes three seconds on a site, and only the attackers can',()=>{
  const c=playing('charge'),[a]=c.play.sites;assert.equal(c.play.atk,0);apart(c);
  put(c,'p3',a[0],a[1]);run(c,200,['p3']);assert.equal(c.play.ph,'fight');apart(c);
  put(c,'p1',a[0]+8,a[1]);run(c,200,['p1']);assert.equal(c.play.ph,'fight','away from the site');
  put(c,'p1',a[0],a[1]);run(c,100,['p1']);assert.equal(c.play.do[0],'p1');
  run(c,40);assert.equal(c.play.do,undefined,'letting go starts again');
  run(c,180,['p1']);assert.equal(c.play.ph,'set');assert.equal(c.play.on,0);assert.equal(c.matchTicks,2100);
});
const planted=()=>{const c=playing('charge');apart(c);const [a]=c.play.sites;put(c,'p1',a[0],a[1]);run(c,181,['p1']);put(c,'p1',-27,0);assert.equal(c.play.ph,'set');return c;};
test('charge: it goes off, or is made safe',()=>{
  const c=planted();c.matchTicks=1;run(c,1);assert.deepEqual(c.play.last,[0,'boom']);assert.deepEqual(c.play.won,[1,0]);assert.ok(c.players.p3.alive);
  const near=planted();put(near,'p3',near.play.bomb[0]+1,near.play.bomb[2]);near.matchTicks=1;run(near,1);assert.equal(near.players.p3.alive,false);assert.deepEqual(near.play.won,[1,0]);assert.equal(near.players.p3.deaths,1);
  const d=planted();put(d,'p3',d.play.bomb[0]+1,d.play.bomb[2]);run(d,299,['p3']);assert.equal(d.play.ph,'set');run(d,2,['p3']);assert.deepEqual(d.play.last,[1,'safe']);
});
test('charge: one life each round, then everyone is back and the teams swap',()=>{
  const c=playing('charge');apart(c);c.damage('p3',500,'p1');run(c,400);assert.equal(c.players.p3.alive,false);assert.equal(c.play.ph,'fight');
  c.damage('p4',500,'p1');run(c,1);assert.deepEqual(c.play.last,[0,'down']);
  delete c.players.p1.shield;c.damage('p1',500,'p2');assert.ok(c.players.p1.hp===100,'nobody is hurt between rounds');
  run(c,300);assert.equal(c.play.r,2);assert.equal(c.play.atk,1);assert.ok(IDS.every(id=>c.players[id].alive));assert.equal(c.drops.length,0);assert.equal(c.matchTicks,6000);
});
test('charge: with the attackers down the charge still has to be made safe, and time favours the defenders',()=>{
  const c=planted();for(const id of ['p1','p2'])c.damage(id,500,'p3');run(c,2);assert.equal(c.play.ph,'set');
  const d=playing('charge');apart(d);d.matchTicks=1;run(d,1);assert.deepEqual(d.play.last,[1,'time']);assert.equal(d.state,'playing');
  d.play.won=[0,3];run(d,301);d.play.atk=0;apart(d);d.matchTicks=1;run(d,2);assert.equal(d.state,'finished');assert.deepEqual(d.leaders(),['p3','p4']);
});
test('charge: losing contact costs nobody their life, or their team the round',()=>{
  const c=playing('charge');apart(c);c.setAway('p2');c.damage('p1',500,'p3');run(c,5);assert.equal(c.play.ph,'fight');c.setAway('p2',false);assert.ok(c.players.p2.alive);
  apart(c);c.damage('p2',500,'p3');run(c,1);assert.equal(c.play.ph,'rest');
  const d=playing('charge');apart(d);d.damage('p1',500,'p3');d.setAway('p1');d.setAway('p1',false);assert.equal(d.players.p1.alive,false,'dead stays dead');
});
test('case: carried home it scores, with only a pistol and at a slower pace',()=>{
  const c=playing('case');apart(c);const at=[...c.play.at],[bx,bz]=c.play.base[0];
  put(c,'p1',at[0]+1,at[2]);run(c,1);assert.equal(c.play.who,'p1');assert.equal(c.players.p1.only,2);assert.equal(c.players.p1.weapon,2);assert.ok(c.players.p1.pace<1);
  run(c,30);assert.equal(c.players.p1.weapon,2);put(c,'p1',bx,bz);run(c,1);
  assert.equal(c.sideScore('p2'),1);assert.equal(c.play.who,undefined);assert.equal(c.players.p1.only,undefined);assert.equal(c.play.at,undefined);
  apart(c);run(c,241);assert.deepEqual(c.play.at,at);
});
test('case: dropped where its carrier falls, and back in the middle after a while',()=>{
  const c=playing('case');apart(c);const mid=[...c.play.at];put(c,'p3',mid[0],mid[2]);run(c,1);assert.equal(c.play.who,'p3');
  put(c,'p3',5,6);c.damage('p3',500,'p1');assert.deepEqual(c.play.at,[5,0,6]);assert.equal(c.play.who,undefined);
  run(c,1201);assert.deepEqual(c.play.at,mid);
  put(c,'p2',mid[0],mid[2]);run(c,1);assert.equal(c.play.who,'p2');c.setAway('p2');assert.ok(c.play.at);assert.equal(c.play.who,undefined);
});
test('a new host carries on from a snapshot, mid-round and mid-carry',()=>{
  const c=planted();c.play.won=[2,1];const s=JSON.parse(JSON.stringify(c.snapshot()));
  const d=new DuoHost(options('charge',{host:'p3'}));d.restore(s);assert.deepEqual(d.play,c.play);assert.equal(d.matchTicks,c.matchTicks);
  d.matchTicks=1;d.step();assert.deepEqual(d.play.won,[3,1]);d.matchTicks=1;d.step();assert.equal(d.play.atk,1);assert.ok(d.players.p1.alive);
  const e=playing('case');apart(e);put(e,'p1',e.play.at[0],e.play.at[2]);run(e,1);const f=new DuoHost(options('case',{host:'p2'}));f.restore(JSON.parse(JSON.stringify(e.snapshot())));
  assert.equal(f.players.p1.only,2);f.damage('p1',500,'p3');assert.ok(f.play.at);
});
test('a copy that only predicts never runs a mode\'s rules',()=>{
  const c=new DuoHost({...options('charge'),onThrow:null});c.startImmediately();assert.equal(c.play,null);run(c,5);assert.equal(c.sideScore('p1'),0);
});
test('what each mode remembers reaches the others unchanged, in the small format',()=>{
  for(const rules of ['hold','charge','case']){
    const sent=[],m=new HostMatch({mode:'pvp',rules,ids:IDS,teams,env:{...flat,zones,spawnPoints},weapons:WEAPONS,worldRayDistance:()=>Infinity,send:(type,p)=>sent.push({type,...p})});
    m.reset({matchId:'m1',matchRevision:1,announce:false});m.core.startImmediately();if(rules==='case')m.core.setTraits('p2',{pace:.8,most:150,only:2});
    const msg=JSON.parse(JSON.stringify({type:'snapshot',room:'r1',mode:'pvp',role:'host',snapshot:m.snapshot('p2')}));
    assert.ok(validateMessage(msg,'host'));const p=pack(msg);assert.equal(typeof p.b,'string',rules);assert.deepStrictEqual(unpack(JSON.parse(JSON.stringify(p))),msg);
    assert.ok(JSON.stringify(msg.snapshot.play).length<220);
    assert.equal(validateMessage({...msg,snapshot:{...msg.snapshot,play:[1]}},'host'),false);assert.equal(validateMessage({...msg,snapshot:{...msg.snapshot,play:{x:'y'.repeat(700)}}},'host'),false);
    m.end(true);assert.deepEqual(sent.at(-1).play,msg.snapshot.play);
  }
});
test('every moment has something to show for every player, and bots always get an answer',()=>{
  for(const c of [playing('hold'),playing('charge'),planted(),playing('case')]){
    const logic=c.logic;let before=null;
    for(let i=0;i<4;i++){
      for(const me of IDS){const v=view(c,me),h=logic.hud(c.play,v);assert.equal(typeof h.line,'string');
        for(const m of h.marks||[])assert.ok(m.key&&m.icon&&(m.player||Number.isFinite(m.x+m.y+m.z)),JSON.stringify(m));
        for(const n of logic.news(before,c.play,v))assert.ok(n.text);
        const t=logic.botTask(c.play,me,{players:c.players,teams,ids:IDS,tick:c.tick,left:c.matchTicks});if(t?.go)assert.ok(Number.isFinite(t.go.x+t.go.z));}
      before=JSON.parse(JSON.stringify(c.play));
      if(c.play.at&&c.ruleName==='case')put(c,'p3',c.play.at[0],c.play.at.at(-1));if(c.ruleName==='charge'&&i===1)c.play.out=['p3','p4'];
      run(c,2);
    }
  }
});
test('every mode can be played alone, by an address the page understands',()=>{
  const at=Object.fromEntries(Modes.LIST.map(m=>[m.id,Modes.alone(m.id)]));
  for(const m of Modes.LIST){
    const {bots,query}=at[m.id];if(m.id==='coop'){assert.deepEqual(at.coop,{bots:0,query:{}});continue;}
    assert.equal(query.localmp,'host');assert.equal(query.transport,'bot');assert.equal(query.rules||'duel',m.rules);
    assert.equal(bots,m.sides==='squad'?0:Modes.mostOf(m)-1,m.id);assert.equal(query.teams,m.sides!=='teams'?undefined:m.most===8?'00001111':'0011');if(bots>1)assert.equal(query.bots,'2345678'.slice(0,bots));
    if(m.sides!=='pair')assert.equal(query.players,bots+1);
  }
  assert.equal(Modes.alone('nothing'),null);assert.equal(at.pvp.query.players,undefined);
});
