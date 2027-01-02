/* What a shot or a blast close by does to this player's own view and hearing, and for how long.
 *
 * Only numbers between 0 and 1: index.html turns them into darker edges, shake, dirt and ringing.
 * Nothing here moves the aim, covers the middle of the view or lasts: it all wears off by itself.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdDanger=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
  const NEAR=2.5,REACH=14,WALL=.45;
  const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
  /** How hard a blast is felt `distance` metres away, with or without a wall between. */
  const force=(distance,wall)=>clamp(1-distance/REACH)*(wall?WALL:1);
  class Danger{
    constructor(){this.clear();}
    clear(){this.edges=this.flinch=this.rumble=this.dirt=0;this.hold=this.dirtHold=0;this.side=1;}
    /** A bullet went past, or landed, `miss` metres away. Shots add up, so a burst weighs more than one. */
    shot(miss){
      const much=clamp(1-miss/NEAR);if(!much)return 0;
      this.edges=Math.min(1,this.edges+.16+.34*much);this.hold=.3;
      this.flinch=Math.min(1,this.flinch+.3+.5*much);this.side=-this.side;
      return much;
    }
    /** Returns how hard it was felt. */
    blast(distance,wall){
      const much=force(distance,wall);if(!much)return 0;
      this.rumble=Math.max(this.rumble,much);this.edges=Math.max(this.edges,much*.8);this.hold=Math.max(this.hold,.3);
      /* dirt only reaches someone near it, and not through a wall */
      const dirt=wall?0:clamp((much-.35)/.45);
      if(dirt>this.dirt){this.dirt=dirt;this.dirtHold=.45;}
      return much;
    }
    step(dt){
      if((this.hold-=dt)<0)this.edges=Math.max(0,this.edges-dt*1.1);
      if((this.dirtHold-=dt)<0)this.dirt=Math.max(0,this.dirt-dt*.75);
      this.flinch*=Math.exp(-13*dt);if(this.flinch<.004)this.flinch=0;
      this.rumble*=Math.exp(-3.4*dt);if(this.rumble<.004)this.rumble=0;
    }
  }
  return Object.freeze({Danger,force,NEAR,REACH});
});
