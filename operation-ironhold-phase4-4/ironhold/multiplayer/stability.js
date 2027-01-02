/* Phase 4.6: multiplayer presentation and observability primitives.
   Does not own collision, damage, shots, or authoritative game rules. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdStability=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const finite=Number.isFinite,TICK_MS=1000/60;
  function nearestAngle(a,b,t){return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;}
  /* Places each snapshot in time by the host's tick count rather than by when its
     packet happened to land, so uneven delivery does not change how fast others
     appear to move. The offset and the host's real tick length are tracked slowly,
     because a struggling host runs its ticks late. */
  class HostClock{
    constructor(){this.clear();}
    clear(){this.tick=-1;this.t=0;this.tickMs=TICK_MS;this.seen=0;this.off=0;this.last=0;this.pace=[];}
    at(tick,arrival){
      if(!this.seen){this.seen=1;this.tick=tick;return this.t=this.last=arrival;}
      const n=tick-this.tick,expected=this.t+n*this.tickMs,err=arrival-expected;
      this.tick=tick;this.seen++;
      this.pace.push((arrival-this.last)/n);this.last=arrival;if(this.pace.length>5)this.pace.shift();
      // Three far-off arrivals in a row are a real shift, not jitter: the host stalled
      // or changed pace. The median pace tells those apart, as a stall is one gap.
      const side=Math.abs(err)>60?Math.sign(err):0;
      this.off=side&&Math.sign(this.off)===side?this.off+side:side;
      if(Math.abs(this.off)>=3){this.off=0;
        this.tickMs=clamp([...this.pace].sort((a,b)=>a-b)[this.pace.length>>1],TICK_MS*.9,TICK_MS*4);
        return this.t=Math.max(this.t+1,arrival);}
      // Same pace of correction however many ticks lie between snapshots.
      const e=clamp(err,-40,40),k=Math.min(n,4);
      this.tickMs=clamp(this.tickMs+.00125*e*k,TICK_MS*.9,TICK_MS*4);
      return this.t=Math.max(this.t+1,expected+Math.max(.05*k,1/this.seen)*e);
    }
  }
  /* How far behind to draw others: just enough that the next snapshot has nearly
     always landed in time. Watches how late each one comes after the one before it,
     by the host's clock. The change is spread out, so motion only runs about 1% fast
     while catching up, or 6% slow while making room. */
  class AdaptiveDelay{
    constructor({startMs=75,minMs=40,maxMs=110,marginMs=5}={}){
      if(![startMs,minMs,maxMs,marginMs].every(finite)||minMs<0||maxMs>500||minMs>startMs||startMs>maxMs)throw Error('bad delay');
      Object.assign(this,{minMs,maxMs,marginMs,startMs});this.clear();
    }
    clear(){this.ms=this.goal=this.startMs;this.gaps=[];this.at=0;this.now=null;}
    /** ms from one snapshot's place in time until the next one landed. */
    saw(gap){
      if(!finite(gap)||gap>400)return;         // a stall or dropout, not this link's jitter
      if(this.gaps.length<480)this.gaps.push(gap);else this.gaps[this.at++%480]=gap; // about 8 s
      if(gap+this.marginMs>this.goal)this.plan();   // grow at once, shrink on the timer
      else if(++this.since>=30||!this.since)this.plan();
    }
    plan(){
      this.since=0;
      const v=[...this.gaps].sort((a,b)=>a-b),worst=v[Math.floor(v.length*.99)]+this.marginMs;
      // Too few yet to trust a low answer.
      this.goal=clamp(v.length<90?Math.max(worst,this.startMs):worst,this.minMs,this.maxMs);
    }
    /** The delay for a frame drawn at `now`. */
    step(now){
      const dt=this.now===null?0:clamp(now-this.now,0,100);this.now=now;
      this.ms+=clamp(this.goal-this.ms,-.01*dt,.06*dt);
      return this.ms;
    }
  }
  /** What a player is doing, for drawing the body. Nothing here decides a hit. */
  function poseOf(p,tick){return {pitch:p.pitch||0,grounded:p.grounded!==false,weapon:p.weapon||0,gun:(p.guns?p.guns[p.weapon]:p.weapon)||0,kit:p.kit?p.kit[p.weapon||0]:0,skin:p.skins?p.skins[p.weapon||0]:0,reloading:p.reloadUntil>tick||p.throwAt>0||p.healT>0,throwing:p.throwAt>0,stabbing:p.knifeAt>0,blade:!!p.blade,sliding:p.slide>0,healing:p.healT>0,hp:p.hp};} // reloading: both hands busy
  class RemoteTimeline{
    /** adapt: options for a delay that fits the connection. shared: another timeline fed
     *  by the same snapshots, whose delay this one follows. */
    constructor({delayMs=100,maxFrames=12,adapt=null,shared=null}={}){
      if(!finite(delayMs)||delayMs<0||delayMs>500||!Number.isInteger(maxFrames)||maxFrames<2||maxFrames>128)throw Error('bad timeline');
      this.delayMs=delayMs;this.maxFrames=maxFrames;this.clock=new HostClock();
      this.adaptive=adapt?new AdaptiveDelay({startMs:delayMs,...adapt}):null;this.shared=shared;this.clear();
    }
    clear(){this.frames=[];this.lifeId=null;this.lastTick=-1;this.placed=null;this.clock.clear();}
    /** A new match may be against someone else. */
    restart(){this.clear();this.adaptive?.clear();}
    get delay(){return this.shared?this.shared.delay:this.adaptive?this.adaptive.ms:this.delayMs;}
    push(p,arrival,tick){
      if(!p||!finite(arrival)||!Number.isSafeInteger(tick)||tick<0||
         !['x','y','z','yaw'].every(k=>finite(p[k]))||
         (p.lifeId!==undefined&&(!Number.isSafeInteger(p.lifeId)||p.lifeId<0)))return false;
      if(tick<=this.lastTick)return false;
      const life=p.lifeId??0;
      // Never interpolate a corpse to a newly spawned life, or blend death poses.
      if(this.lifeId!==null&&(this.lifeId!==life||this.frames.at(-1).alive!==(p.alive!==false)))this.frames=[];
      if(this.adaptive&&this.placed!==null)this.adaptive.saw(arrival-this.placed);
      this.lifeId=life;this.lastTick=tick;this.placed=this.clock.at(tick,arrival);
      this.frames.push({tick,t:this.placed,x:p.x,y:p.y,z:p.z,yaw:p.yaw,alive:p.alive!==false,crouch:p.crouch===true,lifeId:life,pose:poseOf(p,tick)});
      if(this.frames.length>this.maxFrames)this.frames.shift();
      return true;
    }
    sample(now){
      if(!finite(now)||!this.frames.length)return null;
      this.adaptive?.step(now);
      const f=this.frames,target=now-this.delay,as=x=>({...x,view:x.tick});
      if(target<=f[0].t)return as(f[0]);
      for(let i=1;i<f.length;i++){
        if(target<=f[i].t){
          const a=f[i-1],b=f[i];
          const t=clamp((target-a.t)/Math.max(1,b.t-a.t),0,1);
          return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,
            yaw:nearestAngle(a.yaw,b.yaw,t),alive:b.alive,crouch:(t<.5?a:b).crouch,lifeId:b.lifeId,tick:b.tick,
            pose:{...(t<.5?a:b).pose,pitch:a.pose.pitch+(b.pose.pitch-a.pose.pitch)*t},
            view:a.tick+(b.tick-a.tick)*t}; // the host tick on screen, for judging shots
        }
      }
      return as(f.at(-1)); // bounded hold: do not extrapolate through walls
    }
    get length(){return this.frames.length;}
  }
  /* Draws the local player between its last two fixed ticks, so movement is even
     at any frame rate. Presentation only: at most one tick (17 ms) behind. */
  const EASE=Math.exp(-TICK_MS/80); // corrections fade over about a tenth of a second
  const STEP=.1; // m in one tick: a kerb or stair, which no slope reaches at a sprint
  const NO_OFFSET=Object.freeze({x:0,y:0,z:0});
  class LocalView{
    constructor({snapDistance=1.5,easeDistance=.3}={}){
      this.snapDistance=snapDistance;this.easeDistance=easeDistance;this.clear();}
    clear(){this.prev=this.cur=null;this.prevOff=this.off=NO_OFFSET;this.prevStep=this.step=0;}
    /** A new simulation tick. Respawns and teleports are never blended. */
    tick(p){
      const next={x:p.x,y:p.y,z:p.z,lifeId:p.lifeId,grounded:p.grounded},c=this.cur;
      const jump=!c||c.lifeId!==next.lifeId||
        Math.hypot(next.x-c.x,next.y-c.y,next.z-c.z)>this.snapDistance;
      this.prev=jump?next:c;this.cur=next;
      // The feet go up or down a kerb at once. The eyes follow over about a tenth of a second.
      const rise=!jump&&c.grounded&&next.grounded?next.y-c.y:0;
      this.prevStep=jump?0:this.step-(Math.abs(rise)>STEP?rise:0);this.step=this.prevStep*EASE;
      if(Math.abs(rise)>STEP)this.prev={...c,y:next.y};
      this.prevOff=jump?NO_OFFSET:this.off;
      this.off=jump?NO_OFFSET:{x:this.off.x*EASE,y:this.off.y*EASE,z:this.off.z*EASE};
    }
    /** A host correction to the current tick: move both ends, keep the motion.
     * Small ones (packet timing) are eased in. Larger ones mean the prediction was
     * really wrong, so they stay visible. */
    correct(p){
      const c=this.cur,a=this.prev;
      if(!c||c.lifeId!==p.lifeId){this.clear();this.tick(p);return;}
      const x=p.x-c.x,y=p.y-c.y,z=p.z-c.z;
      this.prev={...a,x:a.x+x,y:a.y+y,z:a.z+z};this.cur={x:p.x,y:p.y,z:p.z,lifeId:p.lifeId,grounded:p.grounded};
      const o=this.off,q=this.prevOff,off={x:o.x-x,y:o.y-y,z:o.z-z};
      if(Math.hypot(off.x,off.y,off.z)>this.easeDistance){this.prevOff=this.off=NO_OFFSET;return;}
      this.off=off;this.prevOff={x:q.x-x,y:q.y-y,z:q.z-z};
    }
    sample(alpha){
      const a=this.prev,b=this.cur;if(!b)return null;
      const t=clamp(alpha,0,1),o=this.prevOff,q=this.off,at=k=>a[k]+o[k]+(b[k]+q[k]-a[k]-o[k])*t;
      return {x:at('x'),y:at('y')+this.prevStep+(this.step-this.prevStep)*t,z:at('z')};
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
  /** Numbers the host's next match. Going by the clock keeps a new host window
   *  ahead of one that was closed, so a joining player who stayed open follows it. */
  function nextMatchRevision(previous,now=Date.now()){return Math.max(previous+1,now);}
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
  return Object.freeze({poseOf,HostClock,AdaptiveDelay,RemoteTimeline,LocalView,SampleWindow,nextMatchRevision,notice,correction,replayUnacknowledged});
});
