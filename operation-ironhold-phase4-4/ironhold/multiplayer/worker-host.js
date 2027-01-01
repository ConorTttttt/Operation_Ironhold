/* The page's side of the background match (host-worker.js). */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdWorkerHost=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DT=1000/60;
  /* Draws the other player a little behind the worker, always between two ticks, so
   * motion is even at any frame rate. Ticks are timed by the worker's schedule,
   * not by when their message arrived. */
  class TickView{
    constructor({delayMs=DT+3,maxFrames=16,snapDistance=1.5}={}){
      Object.assign(this,{delayMs,maxFrames,snapDistance});this.clear();}
    clear(){this.frames=[];this.offset=Infinity;}
    push(at,arrival,tick,p){
      // The quickest delivery so far gives the difference between the two clocks.
      this.offset=Math.min(this.offset,arrival-at);
      this.frames.push({at,tick,p:{x:p.x,y:p.y,z:p.z,yaw:p.yaw,alive:p.alive,crouch:p.crouch,lifeId:p.lifeId,...(p.pose&&{pose:p.pose})}});
      if(this.frames.length>this.maxFrames)this.frames.shift();
    }
    sample(now){
      const f=this.frames;if(!f.length)return null;
      const target=now-this.offset-this.delayMs;
      let i=f.findIndex(x=>x.at>=target);if(i<0)i=f.length-1;
      const b=f[i],a=f[Math.max(0,i-1)];
      const t=a===b?1:Math.max(0,Math.min(1,(target-a.at)/(b.at-a.at)));
      return {view:a.tick+(b.tick-a.tick)*t,player:this.blend(a.p,b.p,t)};
    }
    /** Respawns and teleports are never blended. */
    blend(a,b,t){
      if(a.lifeId!==b.lifeId||a.alive!==b.alive||Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)>this.snapDistance)return t<.5?a:b;
      return {...b,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,
        yaw:a.yaw+Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw))*t};
    }
  }
  /** Starts the worker. transfer has the ports it takes over. onfail runs if it cannot start or stops with an error. */
  function connect({url,setup,transfer=[],onmessage,onfail}){
    let failed=false;
    const fail=error=>{if(failed)return;failed=true;worker?.terminate();onfail(error);};
    let worker=null;
    try{worker=new Worker(url);}catch(error){queueMicrotask(()=>fail(error));}
    if(worker){
      worker.onmessage=ev=>{if(!failed)onmessage(ev.data);};
      worker.onerror=ev=>{ev.preventDefault?.();fail(ev.message||'worker could not start');};
      worker.postMessage({type:'start',...setup,ports:transfer},transfer);
    }
    return {post(type,data){if(!failed)worker?.postMessage({type,...data});},stop(){failed=true;worker?.terminate();}};
  }
  return Object.freeze({TickView,connect});
});
