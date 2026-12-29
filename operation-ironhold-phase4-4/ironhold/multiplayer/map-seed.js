/* Both multiplayer players must build the same yard: movement, cover and shots
 * are checked against each PC's own copy of the crates and barrels. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdMapSeed=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /** Same text, same endless sequence of numbers in [0,1), on every machine. */
  function seededRandom(text){
    let h=2166136261;for(const c of String(text))h=Math.imul(h^c.codePointAt(0),16777619);
    return ()=>{h=(h+0x6d2b79f5)|0;
      let t=Math.imul(h^(h>>>15),1|h);t=(t+Math.imul(t^(t>>>7),61|t))^t;
      return ((t^(t>>>14))>>>0)/4294967296;};
  }
  /** Random source for the map: shared by room in multiplayer, plain random solo. */
  function mapRandom(search){
    const q=new URLSearchParams(search);
    if(!['host','client'].includes(q.get('localmp')))return Math.random;
    const room=(q.get('room')||'ironhold-demo').replace(/[^A-Za-z0-9_-]/g,'').slice(0,32)||'ironhold-demo';
    return seededRandom('ironhold-map:'+room);
  }
  return Object.freeze({seededRandom,mapRandom});
});
