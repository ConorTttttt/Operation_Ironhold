/* When someone's boots should be heard, worked out from where they are drawn.
 * Used for the other player, enemies, and this player's jumps in multiplayer.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdFootfalls=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
  // The same strides as this player's own head bob: a step every PI of phase.
  const STRIDE=Math.PI/1.42,CROUCH_STRIDE=Math.PI/1.05;
  const CROUCH_BELOW=3,RUN_ABOVE=6.2;      // between crouching 2.35, walking 4.9 and sprinting 7.9
  class Footfalls{
    constructor(){this.clear();}
    clear(){this.at=null;this.travelled=0;this.speed=0;this.air=0;this.fall=0;this.jumped=false;this.slowest=Infinity;this.leapt=0;}
    /** p: {x,y,z,grounded}. Returns null or {type:'step',gait}, {type:'jump'}, {type:'land',force}. */
    update(p,dt){
      const a=this.at;this.at={x:p.x,y:p.y,z:p.z};
      if(!a||!(dt>0))return null;
      const moved=Math.hypot(p.x-a.x,p.z-a.z);
      if(moved>1.5||Math.abs(p.y-a.y)>2){this.clear();this.at={x:p.x,y:p.y,z:p.z};return null;} // respawn
      const rise=(p.y-a.y)/dt;
      // Positions from the network arrive unevenly, so judge the pace over about a tenth of a second.
      this.speed+=(moved/dt-this.speed)*(1-Math.exp(-dt/.08));
      if(!p.grounded){
        this.air+=dt;this.fall=Math.max(this.fall,-rise);
        // Nothing but a second jump speeds anyone up in the air.
        const again=this.jumped&&this.air>this.leapt+.1&&rise>2&&rise>this.slowest+3.5;
        this.slowest=again||this.air<this.leapt+.1?Infinity:Math.min(this.slowest,rise);
        if(again||(!this.jumped&&this.air<.2&&rise>2.5)){this.jumped=true;this.leapt=this.air;return {type:'jump'};}
        return null;
      }
      const {air,fall}=this;this.air=0;this.fall=0;this.jumped=false;this.slowest=Infinity;this.leapt=0;
      if(air>.12&&fall>3){this.travelled=0;return {type:'land',force:Math.min(1,fall/16)};}
      if(this.speed<.6){this.travelled=Math.min(this.travelled,STRIDE/2);return null;}
      this.travelled+=moved;
      const crouched=this.speed<CROUCH_BELOW;
      if(this.travelled<(crouched?CROUCH_STRIDE:STRIDE))return null;
      this.travelled=0;
      return {type:'step',gait:crouched?'crouch':this.speed>RUN_ABOVE?'run':'walk'};
    }
  }
  /** How close a bullet's path from a to b passes to p, and where. */
  function closestOnPath(a,b,p){
    const d={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},len=d.x*d.x+d.y*d.y+d.z*d.z;
    const t=len?Math.max(0,Math.min(1,((p.x-a.x)*d.x+(p.y-a.y)*d.y+(p.z-a.z)*d.z)/len)):0;
    const point={x:a.x+d.x*t,y:a.y+d.y*t,z:a.z+d.z*t};
    return {t,point,distance:Math.hypot(point.x-p.x,point.y-p.y,point.z-p.z)};
  }
  return Object.freeze({Footfalls,closestOnPath});
});
