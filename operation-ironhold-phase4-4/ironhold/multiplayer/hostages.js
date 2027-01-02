/* The people a mission is about: they wait where they are held, follow whoever freed them, and can be hit by stray
 * bullets. Nobody shoots at them on purpose and nobody can lose the mission with them: one who goes down lies there
 * until a player helps them up. Plain rules without a page, so the tests can run them; the MISSIONS block in
 * index.html walks and draws them, and mode-mission.js lets them be freed and helped.
 *
 * In a match each is [x, z, y, yaw, state, health]: centimetres, degrees, and a state of HELD, FREE or DOWN.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdHostages=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const HELD=0,FREE=1,DOWN=2;
  /* near: how far behind whoever they follow they stop, and apart: what each further one adds, in metres.
   * walk, run, sprint: metres a second, by how far behind they are. swap: how much nearer someone else must be before
   * they follow them instead. heal: health a second, after rest seconds without a hit. harm: times a bullet's damage. */
  const CFG=Object.freeze({near:2.2,apart:1.2,walk:3.2,run:5.2,sprint:7.4,swap:5,heal:14,rest:4,harm:.5,radius:.34,tall:1.7});
  const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),far=(a,b)=>flat(a,b)+Math.abs(a.y-b.y)*3;
  /** Who this one follows: the nearest who stands, and the same one as before unless another is a good deal nearer. */
  function leader(at,players,before){
    let best=null,least=Infinity;
    for(const p of players){const d=far(at,p)-(p.id===before?CFG.swap:0);if(d<least){least=d;best=p;}}
    return best;
  }
  /** How fast they go, d metres behind, when they are number i: nothing when close enough. moving: on the way already. */
  const pace=(d,i,moving=false)=>{const stop=CFG.near+i*CFG.apart+(moving?0:1);return d<=stop?0:d>9?CFG.sprint:d>5?CFG.run:CFG.walk;};
  /** Does a bullet from a along dir (one long), len metres far, go through someone standing at p? */
  function struck(p,a,dir,len){
    const dd=dir.x*dir.x+dir.z*dir.z;if(dd<1e-6)return false;
    const t=((p.x-a.x)*dir.x+(p.z-a.z)*dir.z)/dd;if(t<=.5||t>len)return false;
    const y=a.y+dir.y*t;
    return Math.hypot(a.x+dir.x*t-p.x,a.z+dir.z*t-p.z)<CFG.radius&&y>p.y+.05&&y<p.y+CFG.tall;
  }
  /** h was hit. True when that brings them down. */
  function hurt(h,damage){
    if(h[4]!==FREE)return false;
    h[5]=Math.max(0,Math.round(h[5]-damage*CFG.harm));if(h[5]>0)return false;
    h[4]=DOWN;return true;
  }
  return Object.freeze({HELD,FREE,DOWN,CFG,leader,pace,struck,hurt});
});
