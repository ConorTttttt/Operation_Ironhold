/* Phase 4.6: multiplayer presentation and observability primitives.
   Does not own collision, damage, shots, or authoritative game rules. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdStability=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const finite=Number.isFinite;
  function nearestAngle(a,b,t){return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;}
  class RemoteTimeline{
    constructor({delayMs=100,maxFrames=12}={}){
      if(!finite(delayMs)||delayMs<0||delayMs>500||!Number.isInteger(maxFrames)||maxFrames<2||maxFrames>128)throw Error('bad timeline');
      this.delayMs=delayMs;this.maxFrames=maxFrames;this.frames=[];this.lifeId=null;this.lastTick=-1;
    }
    clear(){this.frames=[];this.lifeId=null;this.lastTick=-1;}
    push(p,arrival,tick){
      if(!p||!finite(arrival)||!Number.isSafeInteger(tick)||tick<0||
         !['x','y','z','yaw'].every(k=>finite(p[k]))||
         (p.lifeId!==undefined&&(!Number.isSafeInteger(p.lifeId)||p.lifeId<0)))return false;
      if(tick<=this.lastTick)return false;
      const life=p.lifeId??0;
      // Never interpolate a corpse to a newly spawned life, or blend death poses.
      if(this.lifeId!==null&&(this.lifeId!==life||this.frames.at(-1).alive!==(p.alive!==false)))this.clear();
      this.lifeId=life;this.lastTick=tick;
      this.frames.push({tick,t:arrival,x:p.x,y:p.y,z:p.z,yaw:p.yaw,alive:p.alive!==false,crouch:p.crouch===true,lifeId:life});
      if(this.frames.length>this.maxFrames)this.frames.shift();
      return true;
    }
    sample(now){
      if(!finite(now)||!this.frames.length)return null;
      const f=this.frames,target=now-this.delayMs;
      if(target<=f[0].t)return {...f[0]};
      for(let i=1;i<f.length;i++){
        if(target<=f[i].t){
          const a=f[i-1],b=f[i];
          const t=clamp((target-a.t)/Math.max(1,b.t-a.t),0,1);
          return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,
            yaw:nearestAngle(a.yaw,b.yaw,t),alive:b.alive,crouch:(t<.5?a:b).crouch,lifeId:b.lifeId,tick:b.tick};
        }
      }
      return {...f.at(-1)}; // bounded hold: do not extrapolate through walls
    }
    get length(){return this.frames.length;}
  }
  /* Draws the local player between its last two fixed ticks, so movement is even
     at any frame rate. Presentation only: at most one tick (17 ms) behind. */
  class LocalView{
    constructor({snapDistance=1.5}={}){this.snapDistance=snapDistance;this.clear();}
    clear(){this.prev=this.cur=null;}
    /** A new simulation tick. Respawns and teleports are never blended. */
    tick(p){
      const next={x:p.x,y:p.y,z:p.z,lifeId:p.lifeId},c=this.cur;
      const jump=!c||c.lifeId!==next.lifeId||
        Math.hypot(next.x-c.x,next.y-c.y,next.z-c.z)>this.snapDistance;
      this.prev=jump?next:c;this.cur=next;
    }
    /** A host correction to the current tick: move both ends, keep the motion. */
    correct(p){
      const c=this.cur,a=this.prev;
      if(!c||c.lifeId!==p.lifeId){this.prev=this.cur=null;this.tick(p);return;}
      const x=p.x-c.x,y=p.y-c.y,z=p.z-c.z;
      this.prev={...a,x:a.x+x,y:a.y+y,z:a.z+z};this.cur={x:p.x,y:p.y,z:p.z,lifeId:p.lifeId};
    }
    sample(alpha){
      const a=this.prev,b=this.cur;if(!b)return null;
      const t=clamp(alpha,0,1);
      return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
    }
  }
  function notice({mode='coop',state='playing',alive=true,respawnAt=0,tick=0,
      reason='',connected=true,hadSnapshot=false,snapshotAgeMs=0}={}){
    if(state==='finished')return {code:'finished',title:reason==='squad-eliminated'?'SQUAD ELIMINATED':'MATCH ENDED',
      detail:reason==='squad-eliminated'?'Both operators have been eliminated.':'Match results are available.'};
    if(hadSnapshot&&(!connected||snapshotAgeMs>4000))return {code:'disconnected',
      title:'CONNECTION INTERRUPTED',detail:'Waiting for host state. Check the MoQ sidecar.'};
    if(state!=='playing')return {code:'hidden',title:'',detail:''};
    if(alive)return {code:'hidden',title:'',detail:''};
    if(mode==='pvp'&&respawnAt>tick)return {code:'respawning',title:'ELIMINATED',
      detail:`Respawning in ${Math.max(1,Math.ceil((respawnAt-tick)/60))}s`};
    return {code:'eliminated',title:'ELIMINATED',detail:'Waiting for teammate — revival is not yet available.'};
  }
  class SampleWindow{
    constructor(max=180){this.max=max;this.values=[];}
    add(n){if(!finite(n)||n<0)return;this.values.push(n);if(this.values.length>this.max)this.values.shift();}
    percentile(p){if(!this.values.length)return null;
      const sorted=[...this.values].sort((a,b)=>a-b);
      return sorted[clamp(Math.ceil(p*sorted.length)-1,0,sorted.length-1)];}
    get count(){return this.values.length;}
  }
  function correction(snapshot,local,{snapThreshold=1.5}={}){
    if(!snapshot||!local)return {distance:0,teleport:true};
    const distance=Math.hypot(snapshot.x-local.x,snapshot.y-local.y,snapshot.z-local.z);
    return {distance,teleport:!finite(distance)||distance>snapThreshold||snapshot.lifeId!==local.lifeId};
  }
  function replayUnacknowledged(authoritative,inputs,ackSeq,move,env,{maxReplay=20}={}){
    if(!authoritative||!Array.isArray(inputs)||!Number.isSafeInteger(ackSeq)||
       typeof move!=='function'||maxReplay<1)throw Error('bad reconciliation');
    const p={...authoritative};
    if(!p.alive)return {player:p,remaining:[],applied:0};
    const remaining=inputs.filter(c=>Number.isSafeInteger(c.seq)&&c.seq>ackSeq)
      .slice(-maxReplay);
    for(const c of remaining)move(p,c,env);
    return {player:p,remaining,applied:remaining.length};
  }
  return Object.freeze({RemoteTimeline,LocalView,SampleWindow,notice,correction,replayUnacknowledged});
});
