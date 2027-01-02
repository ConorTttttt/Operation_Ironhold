/* Changing the loadout during a match: it comes with the next life. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Arsenal=require('./arsenal.js'),{DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js'),{encode,parse}=require('../network/game-wire.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const weapons=[...new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))(),...Arsenal.NEW_GUNS];
const env={move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0};
const cmd=(x={})=>({forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,jumpPress:0,reloadPress:0,...x});
function match(o={}){
  const sent=[],ids=o.ids||['p1','p2'],m=new HostMatch({mode:'pvp',ids,env,weapons,worldRayDistance:()=>Infinity,send:(type,p,to)=>sent.push({type,to,...p}),...o});
  m.reset({matchId:'m1',matchRevision:1});m.connected=true;m.core.startImmediately();
  return {m,c:m.core,sent,run:n=>{for(let i=0;i<n;i++)m.tick(cmd());}};
}
const NEW={guns:[4,1,6,3],kit:[64,0,0,0],gear:1,skins:[2,0,0,0]};
test('a joining player changes everything in the middle of a match, and gets it with the next life',()=>{
  const {m,c,run,sent}=match(),p=c.players.p2;run(5);
  const wire=parse(encode({type:'ready',role:'client',room:'r',mode:'pvp',matchId:'m1',revision:1,...NEW},'client',{compact:true}),'client','r','pvp');
  m.receive(wire,0,'p2');assert.equal(sent.at(-1).readyRevision,1,'the host says it has it');
  run(5);assert.equal(p.guns,undefined);assert.equal(p.mag,30);assert.equal(p.gear,0);assert.equal(c.state,'playing');
  c.damage('p2',500,'p1');run(200);
  assert.ok(p.alive);assert.deepEqual([p.guns,p.kit,p.skins,p.gear,p.mag],[NEW.guns,NEW.kit,NEW.skins,1,30]);
  assert.equal(m.shots.peers.get('local-p2').weaponId,'wr62');assert.equal(m.shots.peers.get('local-p2').mag,30,'the shot rules know the longer magazine');
  c.damage('p2',500,'p1');run(200);assert.deepEqual(p.guns,NEW.guns,'and keeps it');
});
test('the host player changes too, back to the standard guns as well, and bots keep theirs',()=>{
  const {m,c,run}=match({rivals:['p2']}),p=c.players.p1,before=JSON.stringify(c.players.p2.guns);
  m.setReady(NEW.guns,NEW.kit,1,NEW.skins);c.damage('p1',500,'p2');run(200);assert.deepEqual(p.guns,NEW.guns);
  c.damage('p2',500,'p1');run(200);assert.equal(JSON.stringify(c.players.p2.guns),before);
  m.setReady([0,1,2,3],[0,0,0,0],0,[0,0,0,0]);c.damage('p1',500,'p2');run(200);
  for(const k of ['guns','kit','skins'])assert.equal(k in p,false,k);assert.equal(p.gear,0);
});
test('only the last choice counts, and a gun that was picked up is not kept',()=>{
  const {c,run}=match(),p=c.players.p2;c.setGuns('p2',NEW.guns,NEW.kit);c.setGuns('p2',[0,5,2,3],[0,0,0,0]);
  p.own={guns:[0,1,2,3],kit:[0,0,0,0],skins:[0,0,0,0]};p.guns=[0,1,7,3];
  c.damage('p2',500,'p1');run(200);assert.deepEqual(p.guns,[0,5,2,3]);assert.equal(p.own,undefined);assert.equal(p.kit,undefined);
});
test('never in gun game, after the end, or with guns that are not allowed',()=>{
  const gg=match({rules:'gungame'});assert.equal(gg.c.setGuns('p2',NEW.guns,NEW.kit),false);
  const {c,run}=match();for(const [guns,kit] of [[[4,4,2,3],null],[[0,1,2,3],[0,0,0,1]],['x',null]])assert.equal(c.setGuns('p2',guns,kit),false);
  c.damage('p2',500,'p1');run(200);assert.equal(c.players.p2.guns,undefined);
  c.finish('completed');assert.equal(c.setGuns('p2',NEW.guns),false);assert.equal(c.setGear('p2',1),false);assert.equal(c.setSkins('p2',NEW.skins),false);
});
test('a round that starts while they are alive brings it too',()=>{
  const {c}=match();c.setGuns('p2',NEW.guns,NEW.kit);c.respawn('p2');assert.deepEqual(c.players.p2.guns,NEW.guns);assert.equal(c.players.p2.mag,30);
});
