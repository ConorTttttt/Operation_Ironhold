/* The end of a match in slow motion: how fast time passes on the screen, and where the last
 * kill is watched from. Only the picture slows down. The match is over by then, so nothing
 * here can change its result, and every PC works this out for itself from what it already has.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdFinale=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const FINALE=Object.freeze({
    seconds:3.3,      // real time, from the kill to the report
    slow:.2,          // how fast time passes at first
    hold:1.2,quick:2.1, // slow until the one, and back to normal by the other
    recentMs:700,     // a kill counts as the last one when the match ends this soon after it
    waitMs:250,       // word of it may come just after word of the end
    close:3.6,        // m from the body that the camera comes to
    fov:46});
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ease=k=>k*k*(3-2*k);
  /** How fast time passes, t real seconds after the kill. */
  const rateAt=t=>FINALE.slow+(1-FINALE.slow)*ease(clamp((t-FINALE.hold)/(FINALE.quick-FINALE.hold),0,1));
  /** Does a match that ended for this reason end on a kill? Not when time ran out or someone left. */
  const byKill=reason=>!['timeout','peer-left','peer-disconnected'].includes(reason);
  /** Where to watch from: {from, to}, each {x,y,z}, or null when there is no clear view. line: it is on the bullet's way.
   *  body: where the one who died stood; eye: the killer's eyes, or null when it isn't known;
   *  mine: this player is the killer, so the camera starts from there; clear(a,b): nothing solid between. */
  function view({body,eye=null,mine=false,clear}){
    const chest={x:body.x,y:body.y+1.1,z:body.z};
    const dx=eye?eye.x-chest.x:0,dz=eye?eye.z-chest.z:1,far=Math.hypot(dx,dz);
    const along=m=>{const k=m/Math.max(.01,far);return {x:chest.x+dx*k,y:chest.y+(eye.y-chest.y)*k,z:chest.z+dz*k};};
    const low={...chest,y:body.y+.35}; // where the body ends up, which a low wall could hide
    const seen=!!eye&&clear(eye,chest),start=Math.atan2(dx,dz),long=far>FINALE.close+.5;
    const side=(turn,m,up)=>({x:chest.x+Math.sin(start+turn)*m,y:chest.y+up,z:chest.z+Math.cos(start+turn)*m});
    const raised=p=>{const high={...p,y:p.y+.8};return clear(chest,high)?high:p;};
    // The killer goes down the line of the shot, which is open when it can be seen along.
    if(mine&&seen)return {from:{...eye},to:long?raised(along(FINALE.close)):{...eye}};
    // The others come from beside that line, so that the bullet doesn't fly into the camera. Best is
    // where the body can be seen on the ground too.
    if(seen&&long){
      for(const floor of [true,false])for(const turn of [.4,-.4,.8,-.8]){
        const from=side(turn,7,.9),to=side(turn,FINALE.close,.9);
        if(clear(chest,side(turn,7.4,.95))&&(!floor||clear(low,to)))return {from,to};
      }
      return {from:along(Math.min(far-1,7)),to:raised(along(FINALE.close)),line:true};
    }
    // Round a corner, from a grenade or close by: the first open side, those towards the killer first.
    for(const r of [FINALE.close,2.4,1.7])for(const turn of [.9,-.9,.4,-.4,1.5,-1.5,2.2,-2.2,Math.PI])
      if(clear(chest,side(turn,r+.35,.7)))return {from:side(turn,r,.6),to:side(turn,r*.8,.6)};
    return null;
  }
  return Object.freeze({FINALE,rateAt,byKill,view});
});
