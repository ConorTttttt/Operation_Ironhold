/* Scoped accuracy, per-shot aim and crouch presentation, using the shipped
   modules and the weapon numbers read out of index.html. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {AccuracyTracker}=require('./weapon-accuracy.js');
const {HitHistory,ShotAuthority}=require('./hit-authority.js');
const {RemoteTimeline}=require('./stability.js');
const {createPlayer,validateInput}=require('./duo-core.js');
const {encode,parse}=require('../network/game-wire.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const table=html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null');
const WEAPONS=new Function('return '+table)();
const SNIPER=3,RIFLE=0;
const at=(weapon,extra={})=>({...createPlayer(0,0),weapon,...extra});
const settle=(t,p,aim,ticks=60)=>{for(let i=0;i<ticks;i++)t.step(p,aim,1000);return t;};
/** Perfect aim at a still torso `distance` away; returns the hit fraction. */
function hitRate(weapon,distance,spreadOf){
  const w=WEAPONS[weapon],history=new HitHistory(),n=400;let hits=0;
  const auth=new ShotAuthority({history,mode:'pvp',tickRate:60,weapons:[{id:w.id,rpm:60,range:w.range,
    damage:1,headMult:1,pellets:1,magSize:5,spreadRadians:w.spreadBase}]});
  auth.admit('peer','p2',w.id);
  const body=z=>[{part:'body',center:{x:0,y:1.08,z},half:{x:.30,y:.33,z:.23}}];
  for(let i=0;i<n;i++){const tick=i*61;
    history.record(tick,[{id:'p2',kind:'player',team:'b',alive:true,eye:{x:0,y:1.08,z:0},hitboxes:body(0)},
      {id:'p1',kind:'player',team:'a',alive:true,eye:{x:0,y:1.6,z:-distance},hitboxes:body(-distance)}]);
    auth.hostEquip('peer',w.id,5);
    const r=auth.receive('peer',{seq:i,aim:{x:0,y:0,z:-1}},{nowTick:tick,spreadRadians:spreadOf()});
    assert.equal(r.status,'fired');if(r.pellets[0].status==='hit')hits++;}
  return hits/n;
}
test('a scoped sniper shot at the middle of a still enemy always hits',()=>{
  const p=at(SNIPER),t=settle(new AccuracyTracker(WEAPONS),p,true);
  for(const d of [20,30,40,58])assert.equal(hitRate(SNIPER,d,()=>t.spread(p)),1,d+' units');
});
test('an unscoped sniper stays unreliable at range',()=>{
  const p=at(SNIPER),t=settle(new AccuracyTracker(WEAPONS),p,false);
  assert.ok(hitRate(SNIPER,30,()=>t.spread(p))<.6);
});
test('spread matches the on-screen formula for stance, movement, air and bloom',()=>{
  const w=WEAPONS[RIFLE],near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
  const t=settle(new AccuracyTracker(WEAPONS),at(RIFLE),false);
  near(t.spread(at(RIFLE)),w.spreadBase);
  near(t.spread(at(RIFLE,{crouch:true})),w.spreadBase*w.crouchMult);
  near(t.spread(at(RIFLE,{vx:4.9})),w.spreadBase+.7*w.moveSpread);
  near(t.spread(at(RIFLE,{grounded:false})),w.spreadBase+w.airSpread);
  t.fired(at(RIFLE));near(t.spread(at(RIFLE)),w.spreadBase+w.spreadShot);
  for(let i=0;i<50;i++)t.fired(at(RIFLE));near(t.spread(at(RIFLE)),w.spreadMax);
  settle(t,at(RIFLE),true);near(t.spread(at(RIFLE)),w.spreadBase*w.adsSpread);
});
test('the host times the scope itself: no instant aim, none while reloading, drawing or respawned',()=>{
  const p=at(SNIPER),t=new AccuracyTracker(WEAPONS),hip=()=>t.spread(p)>.02;
  t.step(p,true,1000);assert.ok(hip());
  settle(t,p,true);assert.ok(!hip());
  p.reloadUntil=2000;settle(t,p,true);assert.ok(hip());
  p.reloadUntil=0;p.switchUntil=2000;settle(t,p,true);assert.ok(hip());
  p.switchUntil=0;settle(t,p,true);assert.ok(!hip());
  p.lifeId++;t.step(p,true,1000);assert.ok(hip());
});
test('shots carry their own aim over the wire, and malformed aim is refused',()=>{
  const shot=aim=>({type:'shot',role:'client',room:'abc',mode:'pvp',matchId:'m1',seq:1,weapon:'sniper',aim});
  const aim={x:.6,y:0,z:-.8};
  assert.deepEqual(parse(encode(shot(aim),'client'),'client','abc','pvp').aim,aim);
  for(const bad of [null,[],{x:0,y:0},{x:0,y:0,z:0},{x:0,y:0,z:-9},{x:'0',y:0,z:-1},{...aim,damage:9}])
    assert.throws(()=>encode(shot(bad),'client'),JSON.stringify(bad));
});
test('aim-down-sights is an optional boolean input on both validators',()=>{
  const c={seq:1,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false};
  const wire=input=>encode({type:'input',role:'client',room:'abc',mode:'pvp',matchId:'m1',input},'client');
  for(const ok of [c,{...c,ads:true}]){assert.equal(validateInput(ok),true);wire(ok);}
  assert.equal(validateInput({...c,ads:1}),false);assert.throws(()=>wire({...c,ads:1}));
});
test('a remote player crouch survives the smoothing buffer and switches with its own snapshot',()=>{
  const t=new RemoteTimeline({delayMs:100}),p={x:0,y:0,z:0,yaw:0,alive:true,lifeId:0};
  t.push({...p,crouch:false},0,0);t.push({...p,crouch:true},50,3);t.push({...p,crouch:true},100,6);
  assert.equal(t.sample(100).crouch,false);assert.equal(t.sample(110).crouch,false);
  assert.equal(t.sample(145).crouch,true);assert.equal(t.sample(190).crouch,true);
});
test('game sends real camera aim and applies host spread and crouch pose',()=>{
  assert.match(html,/localMP\.onLocalFired\(_fwd, \{shown, spread\}\)/);
  assert.match(fs.readFileSync(path.join(__dirname,'host-match.js'),'utf8'),/spreadRadians:this\.accuracy\[id\]\.spread\(p\)/);
  assert.match(html,/ads:active&&/);
  assert.match(html,/poseCrouch\(p\.crouch\)/);
});
test('the sniper is wild unscoped, exact scoped, and never past the spread the host accepts',()=>{
  const fs=require('node:fs'),path=require('node:path'),{AccuracyTracker:T}=require('./weapon-accuracy.js');
  const W=new Function('return '+fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
  const a=new T(W),p={weapon:3,vx:0,vz:0,grounded:true,crouch:false};
  assert.ok(a.spread(p)>=.1);a.aim=1;assert.ok(a.spread(p)<.0005);a.aim=0;
  for(let i=0;i<9;i++)a.fired(p);assert.ok(a.spread({...p,vx:7.9,grounded:false})<.5);
});

test('the crosshair gap is the edge of where shots can land, for one gun of each kind',()=>{
  const {pelletDirections}=require('./hit-authority.js');
  const source=html.match(/const spreadPixels = (.+);/)[1],spreadPixels=Function('PI','return '+source)(Math.PI);
  const height=1080,fov=75;
  for(const w of WEAPONS){
    const gap=spreadPixels(w.spreadBase,fov,height);let far=0;
    for(let seq=0;seq<3000;seq++)for(const d of pelletDirections({seq,playerId:'p1',aim:{x:0,y:0,z:-1},spread:w.spreadBase,pellets:w.pellets}))
      far=Math.max(far,Math.hypot(d.x,d.y)/-d.z*(height/2)/Math.tan(fov*Math.PI/360));
    assert.ok(far<=gap*1.0001&&far>gap*.99,`${w.id}: ${far} of ${gap}`);
  }
  assert.match(html,/spreadPixels\(currentSpreadMult\(\), camera\.fov, innerHeight\)/);
});
