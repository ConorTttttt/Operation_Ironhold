'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Drops=require('./drops.js'),{DuoHost}=require('./duo-core.js'),{HostMatch}=require('./host-match.js');
const {encode,parse}=require('../network/game-wire.cjs'),{pack}=require('../network/compact-wire.cjs'),{seal}=require('../network/moq/contract.cjs'),{snapshotFits,compressedSize}=require('../network/moq/snapshot-budget.cjs');
const flat={move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0};
const cmd=(x={})=>({forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false,heal:false,jumpPress:0,reloadPress:0,throwPress:0,take:0,...x});
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const Arsenal=require('./arsenal.js');
const weapons=[...new Function('return '+html.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))(),...Arsenal.NEW_GUNS];
/* p2 brings a walnut rifle with a suppressor and a skin. */
function playing({guns=[4,1,2,3],kit=[4,0,0,0],skins=[2,0,0,0],ids=['p1','p2'],...o}={}){
  const sent=[],m=new HostMatch({mode:'pvp',ids,env:flat,weapons,worldRayDistance:()=>Infinity,send:(type,p,to)=>sent.push({type,to,...p}),...o});
  m.reset({matchId:'m1',matchRevision:1});m.connected=true;const c=m.core;
  if(o.rules!=='gungame'){assert.ok(c.setGuns('p2',guns,kit));assert.ok(c.setSkins('p2',skins));}
  c.startImmediately();for(const id of ids)c.endProtection(id);
  const run=(n,x={})=>{for(let i=0;i<n;i++)m.tick(cmd(x));};
  const put=(id,x,z)=>Object.assign(c.players[id],{x,z,y:0});ids.forEach((id,i)=>put(id,i*8,0));run(1);
  return {m,c,run,put,sent,me:c.players.p1,foe:c.players.p2};
}
test('a dead player leaves the gun in their hands, as it was',()=>{
  const g=playing();Object.assign(g.foe,{mag:7,reserve:33});g.c.damage('p2',500,'p1');
  const [d]=g.c.drops;assert.ok(Math.abs(Math.hypot(d.x-8,d.z)-Drops.DROP.aside)<.01);d.x=8;d.z=0;assert.deepEqual({...d,id:0,until:0},{id:0,until:0,gun:4,kit:4,skin:2,mag:7,reserve:33,ammo:true,x:8,y:0,z:0});
  g.run(Drops.DROP.ticks-2);assert.equal(g.c.drops.length,1);g.run(3);assert.equal(g.c.drops.length,0,'it does not lie there for ever');
});
test('nothing is dropped in gun game',()=>{const g=playing({rules:'gungame'});g.c.damage('p2',500,'p1');assert.equal(g.c.drops.length,0);});
test('walking over it gives two magazines for each gun, once, and only if there is room',()=>{
  const g=playing();g.c.damage('p2',500,'p1');g.put('p1',8,0);g.run(2);
  assert.equal(g.c.drops[0].ammo,true,'a full player leaves it for someone else');
  Object.assign(g.me,{reserve:10});g.me.inventory[1].reserve=47;g.run(1);
  assert.equal(g.me.reserve,70);assert.equal(g.me.inventory[0].reserve,70);assert.equal(g.me.inventory[1].reserve,48);assert.equal(g.me.inventory[2].reserve,90);
  assert.equal(g.c.drops[0].ammo,false);g.run(20);assert.equal(g.me.reserve,70);
});
test('taking the gun puts it on its own key and leaves the old one in its place',()=>{
  const g=playing();Object.assign(g.foe,{mag:7,reserve:33});g.c.damage('p2',500,'p1');const id=g.c.drops[0].id;
  g.run(1,{take:id});assert.equal(g.me.guns,undefined,'too far away');
  g.put('p1',8.5,0);g.me.weapon=0;g.run(1,{weapon:2});g.run(60,{weapon:2});
  g.run(1,{weapon:2,take:id});
  assert.deepEqual([g.me.guns,g.me.kit,g.me.skins],[[4,1,2,3],[4,0,0,0],[2,0,0,0]]);assert.deepEqual([g.me.weapon,g.me.mag,g.me.reserve],[0,7,73],'its rounds, and the ammunition that lay with it');
  assert.ok(g.me.switchUntil>g.c.tick);assert.equal(g.c.drops.length,1);assert.equal(g.c.drops[0].gun,0);assert.equal(g.c.drops[0].mag,30);
  // Their screen still asks for the pistol until it hears of this; that must not put the rifle away again.
  g.run(5,{weapon:2,take:id});assert.equal(g.me.weapon,0);g.run(2,{weapon:0});g.run(1,{weapon:2});assert.equal(g.me.weapon,2);
});
test('the gun taken is the one that fires, with its own numbers',()=>{
  const g=playing();Object.assign(g.foe,{mag:7});g.c.damage('p2',500,'p1');g.put('p1',8,0);g.run(1,{take:g.c.drops[0].id});
  g.m.fire({seq:1,aim:{x:0,y:0,z:-1},weapon:'wr62'});g.run(3);assert.equal(g.me.mag,7,'not while it is being drawn');
  g.run(70);g.m.fire({seq:2,aim:{x:0,y:0,z:-1},weapon:'wr62'});g.run(3);assert.equal(g.me.mag,6);
  assert.equal(g.m.shots.peers.get('local-p1').def.suppressed??true,true);
  // The same gun in another skin is a different magazine too.
  g.c.leaveGun({gun:4,kit:4,skin:1,mag:2,reserve:5},{x:8,y:0,z:0},false);g.run(1,{take:g.c.drops.at(-1).id});g.run(70);assert.equal(g.me.mag,2);
});
test('two who reach for it at once: one gets it',()=>{
  const g=playing({ids:['p1','p2','p3']});g.c.damage('p2',500,'p1');const id=g.c.drops[0].id;g.put('p1',8,.5);g.put('p3',8,-.5);
  g.m.hostInput({...cmd({take:id}),seq:900});g.c.accept({...cmd({take:id}),seq:1},'p3');g.run(3,{take:id});
  const got=['p1','p3'].filter(i=>g.c.players[i].guns);assert.equal(got.length,1);assert.equal(g.c.drops.length,1);
});
test('the next life starts with the guns that were chosen, and a taken one can be dropped in turn',()=>{
  const g=playing();g.c.damage('p2',500,'p1');g.put('p1',8,0);g.run(1,{take:g.c.drops[0].id});assert.ok(g.me.own);
  g.c.damage('p1',500,'p2');assert.equal(g.c.drops.at(-1).gun,4);g.run(200);
  assert.equal(g.me.alive,true);assert.deepEqual([g.me.guns,g.me.kit,g.me.skins,g.me.own],[undefined,undefined,undefined,undefined]);assert.equal(g.me.mag,30);
  assert.deepEqual(g.foe.guns,[4,1,2,3],'and they keep theirs');
});
test('swapping back leaves nothing borrowed',()=>{
  const g=playing();g.c.damage('p2',500,'p1');g.put('p1',8,0);g.run(1,{take:g.c.drops[0].id});g.run(70);g.run(1,{take:g.c.drops[0].id});
  assert.equal(g.me.own,undefined);assert.equal(g.me.guns,undefined);assert.equal(g.c.drops[0].gun,4);
});
test('a gun like your own is not offered',()=>{
  const g=playing({guns:[0,1,2,3],kit:[0,0,0,0],skins:[0,0,0,0]});g.c.damage('p2',500,'p1');g.put('p1',8,0);
  assert.equal(Drops.offer(g.me,g.c.drops),null);assert.equal(g.c.takeGun('p1',g.c.drops[0].id,0),false);
});
test('a new host keeps the guns on the ground and what everyone chose',()=>{
  const g=playing();g.c.damage('p2',500,'p1');g.put('p1',8,0);g.run(1,{take:g.c.drops[0].id});
  const s=JSON.parse(JSON.stringify(g.c.snapshot())),h=new DuoHost({mode:'pvp',...flat});h.restore(s);
  assert.deepEqual(h.drops,g.c.drops);h.damage('p1',500,'p2');assert.ok(h.drops[1].id>h.drops[0].id);
  for(let i=0;i<200;i++)h.step();assert.equal(h.players.p1.guns,undefined);
});
test('a full field of guns fits in one packed message and arrives unchanged',t=>{
  const g=playing({ids:['p1','p2','p3','p4'],teams:{p1:0,p2:0,p3:1,p4:1}}),pick=[4,5,6,8],own={guns:[0,5,2,3],kit:[20,0,4,0],skins:[1,2,1,0]};
  for(const p of Object.values(g.c.players))Object.assign(p,{x:Math.random()*50-25,z:Math.random()*50-25,guns:pick,kit:[0,0,0,0],skins:[1,1,1,1],own});
  for(let i=0;i<12;i++)g.c.leaveGun({gun:i%9,kit:0,skin:i%3,mag:i,reserve:100+i},{x:Drops.cm(Math.random()*50-25),y:4.42,z:Drops.cm(Math.random()*50-25)},i%2>0);
  assert.equal(g.c.drops.length,Drops.DROP.most);g.c.tick+=9000;for(const d of g.c.drops)d.until+=9000;
  const m=JSON.parse(JSON.stringify({type:'snapshot',role:'host',mode:'pvp',room:'r1',snapshot:g.m.snapshot('p2')}));
  assert.equal(typeof pack(m).b,'string');assert.deepEqual(parse(encode(m,'host',{compact:true}),'host','r1','pvp'),m);
  const packet={...seal(m,'host','r1','pvp'),session_id:'a'.repeat(32)};t.diagnostic(compressedSize(packet)+' bytes');assert.ok(snapshotFits(packet));
  for(const bad of [{gun:99},{kit:3},{x:1e9},{id:0},{ammo:1},{skin:99}]){const b=JSON.parse(JSON.stringify(m));Object.assign(b.snapshot.drops[0],bad);assert.equal(parse(JSON.stringify(b),'host','r1','pvp'),null,JSON.stringify(bad));}
});

test('whoever has fired can take ammunition, even with everything spare still full',()=>{
  const g=playing();g.c.damage('p2',500,'p1');g.put('p1',8,0);g.run(2);assert.equal(g.c.drops[0].ammo,true);
  // fired from the gun in hand, as the shot rules count it
  g.m.fire({seq:1,aim:{x:0,y:0,z:-1},weapon:'rifle'});g.run(3);
  assert.equal(g.me.mag+g.me.reserve,240,'no more than a life starts with');assert.equal(g.me.reserve,211);assert.equal(g.c.drops[0].ammo,false);
});
test('a practice bot brings other guns than the player, whatever they chose',()=>{
  for(const guns of [[0,1,2,3],[4,5,6,8],[0,5,7,3]])for(const r of [0,.5,.999]){
    const bot=Arsenal.others(guns,()=>r);assert.ok(Arsenal.validPick(bot));assert.ok(bot.every((n,i)=>n!==guns[i]));
  }
  const m=new HostMatch({mode:'pvp',env:flat,weapons,worldRayDistance:()=>Infinity,send(){},rivals:['p2']});
  m.reset({matchId:'m1',matchRevision:1});m.setReady([4,1,2,3],[0,0,0,0]);
  const {p1,p2}=m.core.players;assert.ok(Arsenal.slotOf(p2.guns[0])===0&&p2.guns[0]!==4);assert.equal(p2.guns[1],5);assert.equal(Drops.same(p1,{...Drops.gunAt(p2,2)}),false);
});
