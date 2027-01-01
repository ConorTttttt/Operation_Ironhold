/* The knife: one key stabs with the left hand while the gun stays in the right.
 *
 * The host (or the page, in the mission against the squad) decides who is hit, a moment
 * after the press. Two hits kill from the front and one from behind. In gun game it is
 * also the last weapon: whoever has finished the guns may use nothing else.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdMelee=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* In ticks: wind, from the press to the hit; recover, until the gun is back up; hold, how long a
   * press waits for hands that are still busy. front and back: damage. Two from
   * the front kill a player in armour and the toughest soldier; only Survival's first, weak ones fall to one. reach: metres between two
   * bodies' middles. rise: how much higher or lower the other may stand. wide: how far off the
   * middle of the view, and behind: how far from straight behind, in radians. */
  const KNIFE=Object.freeze({wind:8,recover:26,hold:10,front:78,back:400,reach:2.1,rise:1.3,wide:.85,behind:1.05,draw:24});
  /** Radians between the way `yaw` looks and the way from a to b. */
  const off=(yaw,a,b)=>{const t=Math.atan2(a.x-b.x,a.z-b.z)-yaw;return Math.abs(Math.atan2(Math.sin(t),Math.cos(t)));};
  /** Is a standing behind b, who looks along b.yaw? */
  const isBehind=(a,b)=>off(b.yaw,b,a)>Math.PI-KNIFE.behind;
  /** Whom a stab hits: {target, back, distance}, or null. from: {x,y,z,yaw,height}, by the feet.
   *  list: the bodies it may hit, {id,x,y,z,yaw,height}. clear(a,b): nothing solid is between. */
  function strike(from,list,clear){
    let best=null,least=Infinity;const hand={x:from.x,y:from.y+from.height*.8,z:from.z};
    for(const b of list){
      const distance=Math.hypot(b.x-from.x,b.z-from.z),aside=off(from.yaw,from,b);
      if(distance>KNIFE.reach||Math.abs(b.y-from.y)>KNIFE.rise||distance>.5&&aside>KNIFE.wide)continue;
      const score=distance+aside;
      if(score>=least||![.8,.5].some(part=>clear(hand,{x:b.x,y:b.y+b.height*part,z:b.z})))continue;
      least=score;best={target:b.id,back:isBehind(from,b),distance};
    }
    return best;
  }
  const damageOf=hit=>hit.back?KNIFE.back:KNIFE.front;
  /* A stab is told of like a shot, numbered by its tick and well above any shot or blast. */
  const stabSeq=tick=>2e9+tick;

  /* ---- what it looks like ---- */
  let shapes=null;
  /** Real size, 29 cm: the blade points along -z with its edge down, and the grip is at the middle. */
  function model(THREE){
    if(!shapes){
      const mat=(color,roughness,metalness)=>new THREE.MeshStandardMaterial({color:new THREE.Color(color).convertSRGBToLinear(),roughness,metalness});
      const steel=mat(0x83898e,.38,.6),dark=mat(0x24272a,.55,.3),rubber=mat(0x2b2c27,.88,0);
      // Seen from the side: a straight back that drops to the point, and a curved edge.
      const side=new THREE.Shape();side.moveTo(0,.013);side.lineTo(.105,.013);side.quadraticCurveTo(.140,.010,.168,-.004);
      side.quadraticCurveTo(.140,-.017,.108,-.018);side.lineTo(.018,-.018);side.lineTo(.012,-.011);side.lineTo(0,-.011);side.closePath();
      const blade=new THREE.ExtrudeGeometry(side,{depth:.0008,bevelEnabled:true,bevelThickness:.0016,bevelSize:.0035,bevelSegments:1,curveSegments:8});
      blade.translate(0,0,-.0004);blade.rotateY(Math.PI/2);blade.translate(0,0,-.062);
      const box=(w,h,d,z,y=0)=>new THREE.BoxGeometry(w,h,d).translate(0,y,z);
      const grip=new THREE.CylinderGeometry(.0125,.0135,.108,12).rotateX(Math.PI/2).scale(.82,1.12,1);
      shapes=[[blade,steel],[box(.013,.052,.009,-.060),dark],[grip,rubber],[box(.020,.030,.014,.058),dark],
        ...[-.036,-.018,0,.018,.036].map(z=>[new THREE.CylinderGeometry(.0146,.0146,.006,12).rotateX(Math.PI/2).scale(.82,1.1,1).translate(0,0,z),rubber])];
    }
    const g=new THREE.Group();for(const [geometry,material] of shapes)g.add(new THREE.Mesh(geometry,material));
    return g;
  }
  return Object.freeze({KNIFE,off,isBehind,strike,damageOf,stabSeq,model});
});
