/* Operation Ironhold: host-side weapon spread, ticked at the fixed 60 Hz rate.
 * Mirrors currentSpreadMult() in index.html so a shot lands where the shooter's
 * own crosshair says it can. Clients only report whether they are holding aim;
 * the host owns the aim timing, bloom, movement and stance that set the spread.
 */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./arsenal.js'):root.IronholdArsenal);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdAccuracy=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Arsenal){
  'use strict';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const easeInOutCubic=k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;
  const FIELDS=['spreadBase','spreadMax','spreadShot','spreadRecover','moveSpread','airSpread','crouchMult','adsSpread','adsTime'];
  const {inHand,fitInHand}=Arsenal;
  class AccuracyTracker{
    constructor(weapons){
      if(!Array.isArray(weapons)||!weapons.length||weapons.some(w=>FIELDS.some(k=>!Number.isFinite(w[k])||w[k]<0)||w.adsTime===0))
        throw Error('invalid accuracy specs');
      this.weapons=weapons.map(w=>Object.freeze(Object.fromEntries(FIELDS.map(k=>[k,w[k]]))));
      this.fit=Arsenal.fitter(this.weapons);
      this.lifeId=null;this.reset();
    }
    reset(){this.aim=0;this.bloom=this.weapons.map(w=>w.spreadBase);}
    /** Once per host tick, after the player's movement step. */
    step(p,wantsAim,tick,dt=1/60){
      if(p.lifeId!==this.lifeId){this.lifeId=p.lifeId;this.reset();}
      const gun=inHand(p),w=this.fit(gun,fitInHand(p));
      const aiming=!!wantsAim&&p.alive&&!p.reloadUntil&&tick>=p.switchUntil;
      this.aim=clamp(this.aim+(aiming?dt:-dt)/w.adsTime,0,1);
      this.bloom[gun]=Math.max(w.spreadBase,this.bloom[gun]-w.spreadRecover*dt);
    }
    spread(p){
      const gun=inHand(p),w=this.fit(gun,fitInHand(p)),speed=Math.hypot(p.vx,p.vz);
      let s=this.bloom[gun]+speed/7*w.moveSpread;
      if(!p.grounded)s+=w.airSpread;
      if(p.crouch&&speed<.6)s*=w.crouchMult;
      return s*(1+(w.adsSpread-1)*easeInOutCubic(this.aim));
    }
    fired(p){const gun=inHand(p),w=this.fit(gun,fitInHand(p));
      this.bloom[gun]=Math.min(w.spreadMax,this.bloom[gun]+w.spreadShot);}
  }
  return Object.freeze({AccuracyTracker});
});
