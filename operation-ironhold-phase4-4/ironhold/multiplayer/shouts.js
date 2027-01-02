/* What soldiers shout, and when. The recordings are in audio/, as shout_*; SFX.shout() in index.html plays them.
 * Every page works this out for itself from what it is already sent, so nothing about it goes over the network.
 */
(function(root,factory){
  const dep=(name,path)=>typeof module==='object'&&module.exports?require(path):root[name];
  const api=factory(dep('IronholdItems','./items.js'));
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdShouts=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Items){
  'use strict';
  /* low: the health where the heartbeat starts. well: a wound below `low` is only news to someone who was
   * this well before it. rest: seconds before the same person says so again; health comes back by itself,
   * so they can cross that line often. */
  const HIT=Object.freeze({low:40,well:60,rest:20});
  /** What someone throwing this shouts. Nobody calls "frag out" over smoke. */
  const forThrow=(gear,random=Math.random)=>gear===Items.SMOKE?random()<.5?'cover':'hole':random()<.7?'frag':'hole';
  /** Follows one person's health and says when they should shout that they are hit. */
  class Hurt{
    constructor(){this.ready=true;this.last=-Infinity;}
    /** hp: 0 or less for someone who is down. now: milliseconds. */
    step(hp,now){
      if(hp<=0){this.ready=false;return false;}     // a killing shot leaves no breath for it, nor does starting again
      if(hp>=HIT.well){this.ready=true;return false;}
      if(!this.ready||hp>HIT.low)return false;
      this.ready=false;
      if(now-this.last<HIT.rest*1000)return false;
      this.last=now;return true;
    }
  }
  return Object.freeze({HIT,forThrow,Hurt});
});
