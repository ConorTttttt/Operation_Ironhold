/* Hunted: everyone for themselves, and one player is the hunted. They are much harder
 * to kill, but everyone else always sees where they are. Whoever kills them becomes
 * the hunted. Only kills by the hunted, or of them, score.
 *
 * Nobody is hunted at first, and nobody after the hunted kills themselves or leaves:
 * then the next kill, whoever makes it, scores and decides. All of the mode's state is
 * the id of the hunted player, which goes in the snapshot, so a new host can carry on.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdHunted=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* health, armor: what the hunted starts with; anyone else has 100 and 50. perKill: health
   * the hunted gets back for a kill, as a medical kit only helps below 100. */
  const HUNTED=Object.freeze({health:200,armor:100,perKill:50,points:10});

  /** Makes a living player the hunted. Returns who is hunted now. */
  function crown(id,players){
    const p=players[id];if(!p?.alive)return null;
    p.hp=HUNTED.health;p.armor=HUNTED.armor;return id;
  }
  /** Someone died. killer is null for a grenade at one's own feet, or a fall.
   *  Returns who is hunted now, and who scored, if anyone. */
  function killed({hunted,killer,victim,players}){
    if(!killer||killer===victim)return {hunted:victim===hunted?null:hunted,scored:null};
    if(killer===hunted){
      const p=players[killer];if(p.alive)p.hp=Math.min(HUNTED.health,p.hp+HUNTED.perKill);
      return {hunted,scored:killer};
    }
    // Two other players: it changes nothing, unless there is nobody to hunt.
    if(hunted&&victim!==hunted)return {hunted,scored:null};
    // Killed by someone who died first, for instance by a grenade already thrown: nobody is hunted.
    return {hunted:crown(killer,players),scored:killer};
  }

  /** Where to draw the marker. at: the player in view space, x right, y up and -z ahead.
   *  fov is the vertical one, in radians. Returns screen pixels, and when they are out of
   *  view, the edge of the screen in their direction and the angle of an arrow pointing there. */
  function marker(at,{width,height,fov,margin=56}){
    const f=height/2/Math.tan(fov/2),ahead=-at.z;
    if(ahead>.1){
      const x=width/2+at.x/ahead*f,y=height/2-at.y/ahead*f;
      if(x>=margin&&x<=width-margin&&y>=margin&&y<=height-margin)return {x,y,edge:false,angle:0};
    }
    // Someone straight behind is shown at the bottom, as there is no "down" to turn to otherwise.
    let dx=at.x,dy=-at.y;
    if(ahead<=.1)dy=Math.max(Math.abs(at.y),Math.hypot(at.x,at.z)*.35);
    const n=Math.hypot(dx,dy)||1;dx/=n;dy/=n;
    const reach=Math.min((width/2-margin)/Math.max(Math.abs(dx),1e-6),(height/2-margin)/Math.max(Math.abs(dy),1e-6));
    return {x:width/2+dx*reach,y:height/2+dy*reach,edge:true,angle:Math.atan2(dy,dx)};
  }
  return Object.freeze({HUNTED,crown,killed,marker});
});
