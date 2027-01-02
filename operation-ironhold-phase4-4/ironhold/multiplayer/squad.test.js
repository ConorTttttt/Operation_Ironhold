/* The mission soldiers after a player on another level: a few go up, the rest don't gather below. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const Bot=require('./bot-player.js');
const source=html.match(/const squad = (\(\(\) => \{[\s\S]*?\n\}\)\(\));/)[1];
const DECK=4,flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
class V{constructor(){this.set(0,0,0);}set(x,y,z){return Object.assign(this,{x,y,z});}copy(v){return this.set(v.x,v.y,v.z);}
  length(){return Math.hypot(this.x,this.y,this.z);}divideScalar(n){return this.set(this.x/n,this.y/n,this.z/n);}}
/** Open ground with a deck over x<-10, |z|<10, and a ramp up to it from x=0 along z=0. Without `ramp` nobody can get up. */
function scene({ramp=true,at={x:-16,y:DECK,z:0}}={}){
  const up=(x,z)=>x<=-10&&Math.abs(z)<=10?DECK:ramp&&x<=0&&x>-10&&Math.abs(z)<=1.5?-x*DECK/10:0;
  const world={blocked:()=>false,groundAt:(x,z,maxY)=>{const y=up(x,z);return y<=maxY+.02?y:0;}};
  let clock=1000;const player={pos:{...at}},ST={PATROL:0,COMBAT:2};
  const enemies=Array.from({length:10},(_,idx)=>({idx,dead:false,state:ST.COMBAT,steps:[],stepsAt:0,upper:false,obj:{position:{x:4+idx%5*4,y:0,z:-16+idx*3.5}}}));
  const squad=new Function('env','with(env){return '+source+'}')({get perfNow(){return clock;},THREE:{},localMP:null,player,enemies,ST,STAND_H:1.72,HALF:30,MAP:{deck:DECK},
    gates:{without:work=>work()},colliders:[],worldSolid:[],groundMesh:[],ceilMesh:[],groundAt:world.groundAt,rand:(a,b)=>(a+b)/2,_eDir:new V(),_revDir:new V(),
    losRay:{set(){},intersectObjects:()=>[]},window:{IronholdBot:Bot,IronholdMapCollision:{create:()=>world}}});
  /** Nobody ever sees him here, so they only walk. */
  const run=seconds=>{for(let t=0;t<seconds*30;t++){clock+=1000/30;squad.step();
    for(const e of enemies){if(e.dead)continue;const p=e.obj.position,w=squad.hunt(e);if(!w||w.stay)continue;
      p.x+=w.x*3.2/30;p.z+=w.z*3.2/30;p.y=world.groundAt(p.x,p.z,p.y+.75);}}};
  return {enemies,player,run,squad,below:()=>enemies.filter(e=>!e.dead&&e.obj.position.y<player.pos.y-1.5&&flat(e.obj.position,player.pos)<6).length,
    above:()=>enemies.filter(e=>!e.dead&&Math.abs(e.obj.position.y-player.pos.y)<1.5)};
}
test('three go up after a player upstairs and nobody waits underneath',()=>{
  const s=scene();s.run(25);
  assert.equal(s.above().length,3);assert.equal(s.below(),0);
  const rest=s.enemies.filter(e=>!s.above().includes(e));
  for(const a of rest)for(const b of rest)if(a!==b)assert.ok(flat(a.obj.position,b.obj.position)>1.5,'they stand apart');
});
test('when one of them falls, another goes up in his place',()=>{
  const s=scene();s.run(25);const first=s.above();first[0].dead=true;s.run(25);
  assert.equal(s.above().length,3);assert.ok(s.above().some(e=>!first.includes(e)));
});
test('nobody can get up there: they spread out around him',()=>{
  const s=scene({ramp:false});s.run(25);
  assert.equal(s.above().length,0);assert.equal(s.below(),0);
});
test('on his own level a soldier goes straight at him, and the last one comes down the ramp after him',()=>{
  const s=scene({at:{x:10,y:0,z:0}});assert.equal(s.squad.hunt(s.enemies[0]),null);
  Object.assign(s.enemies[1].obj.position,{x:-16,y:DECK,z:5});for(const e of s.enemies)e.dead=e.idx!==1;s.run(25);
  assert.ok(s.enemies[1].obj.position.y<.1&&flat(s.enemies[1].obj.position,s.player.pos)<3);
});
