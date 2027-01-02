/* How a body goes down: what struck it, where, and how hard. This only shapes the picture;
 * every PC works it out for itself from the word of the kill that it already has.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdFalls=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const FALLS=Object.freeze({
    shotgun:[4.6,1.0],  // m/s with the whole load close up, and with what is left of it far away
    near:3,far:16,      // m: the whole load lands up to the one, and only a little of it from the other
    shotgunLift:1.5,
    gun:[.55,.0125,2.6],// any other gun: at least this, more for each point of damage, up to this
    knife:.5,
    blast:[5.4,1.4],lift:[3.4,.8],reach:7, // a grenade at your feet, and one at the edge of its reach
    late:.3});          // s: word of the kill may come this long after the body began to fall
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=([a,b],t)=>a+(b-a)*t;
  /** {x, z, speed, lift, part, drop} for Soldier.die().
   *  gun: {damage, pellets}, 'knife', 'blast' or nothing when it isn't known. part: where it landed.
   *  dir: which way it went, or else from: where it came from. at: the body. */
  function blow({gun=null,part='chest',dir=null,from=null,at}){
    let x=dir?dir.x:from?at.x-from.x:0,z=dir?dir.z:from?at.z-from.z:0;
    const n=Math.hypot(x,z);if(n>1e-4){x/=n;z/=n;}else x=z=0;
    const far=from?Math.hypot(at.x-from.x,at.z-from.z):FALLS.near,out={x,z,speed:0,lift:0,part,drop:false};
    if(gun==='blast'){const t=clamp(far/FALLS.reach,0,1);out.speed=mix(FALLS.blast,t);out.lift=mix(FALLS.lift,t);out.part='blast';}
    else if(gun==='knife')out.speed=FALLS.knife;
    else if(gun?.pellets>1){ // thrown, wherever it lands
      const t=clamp((far-FALLS.near)/(FALLS.far-FALLS.near),0,1);
      out.speed=mix(FALLS.shotgun,t);out.lift=FALLS.shotgunLift*(1-t);
    }else{
      out.speed=gun?Math.min(FALLS.gun[2],FALLS.gun[0]+FALLS.gun[1]*gun.damage):FALLS.gun[0];
      out.drop=part==='head'; // his legs go at once, and he falls where he stood
    }
    return out;
  }
  return Object.freeze({FALLS,blow});
});
