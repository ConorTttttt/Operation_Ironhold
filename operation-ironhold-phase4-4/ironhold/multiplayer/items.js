/* Grenades, smoke and medical kits: the numbers, how a grenade flies, and what smoke hides.
 *
 * The host (or the page, in the mission against the squad) owns a Field: everything
 * thrown that is still flying, burning or has just gone off. The list goes to every
 * player as it is, so all of them see the same smoke in the same place. Whether smoke
 * blocks a view is worked out here for the bots, the squad and controllers, and by the
 * same sum in smoke-shader.js for what is drawn.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdItems=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const RATE=60,DT=1/RATE,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  /* What a player can bring, by number. Add new ones at the end. */
  const GEAR=Object.freeze([
    Object.freeze({id:'frag',name:'FRAG GRENADE',blurb:'Goes off 2.5 seconds after the throw. Cover stops the blast.'}),
    Object.freeze({id:'smoke',name:'SMOKE GRENADE',blurb:'Hides everything behind it for 12 seconds, from everyone.'})]);
  const FRAG=0,SMOKE=1;
  const validGear=g=>g===FRAG||g===SMOKE;
  /* How many of each a life starts with. Co-op and the mission give nobody a second life. */
  const SUPPLY=Object.freeze({pvp:Object.freeze({grenades:1,medkits:1}),coop:Object.freeze({grenades:3,medkits:1}),
    none:Object.freeze({grenades:0,medkits:0})});
  /* Ticks from the press until it leaves the hand, and until the gun is back up after that. */
  const THROW=Object.freeze({wind:15,recover:20,speed:19,lift:2.2,carry:.5});
  const HEAL=Object.freeze({ticks:180,health:60});
  /* Health comes back by itself after `wait` ticks without being hurt, `each` a tick, up to `full`. Armour
   * doesn't, and nor does the extra health of a mode. Against soldiers, who don't heal, the wait is longer. */
  const REGEN=Object.freeze({wait:Object.freeze({pvp:300,coop:480}),each:.2,full:100});
  /** Someone's health one tick later. calm: ticks since they were last hurt. most: their full health, if a mode changed it. */
  function regrow(hp,calm,mode,most=REGEN.full){
    const top=Math.min(REGEN.full,most);return hp<=0||hp>=top||calm<REGEN.wait[mode]?hp:Math.min(top,hp+REGEN.each);
  }
  const BLAST=Object.freeze({fuse:150,damage:150,full:1.5,reach:7,raise:.3,shown:20});
  const CLOUD=Object.freeze({fuse:180,least:45,radius:3.6,rise:1.3,grow:70,burn:720,fade:100,density:2.2,hides:2.3,most:6});
  const BALL=.06,GRAVITY=-16,MAX_ITEMS=12;

  /* ---- smoke ---- */
  /** How big and how thick a cloud is, `age` ticks after it went off. */
  function cloudAt(age){
    if(!(age>=0)||age>=CLOUD.burn)return {radius:0,density:0};
    const g=clamp(age/CLOUD.grow,0,1),open=1-Math.pow(1-g,3);
    return {radius:CLOUD.radius*(.3+.7*open),density:CLOUD.density*clamp(age/20,0,1)*clamp((CLOUD.burn-age)/CLOUD.fade,0,1)};
  }
  /** The clouds in a list of items: [{x,y,z,radius,density,age,id}]. */
  const clouds=(list,tick)=>(list||[]).filter(i=>i.kind===SMOKE&&i.off).map(i=>({id:i.id,x:i.x,y:i.y+CLOUD.rise,z:i.z,age:tick-i.at,...cloudAt(tick-i.at)})).filter(c=>c.density>0);
  /** How much smoke lies between two points. Thickest in the middle of a cloud, none at its edge. */
  function smokeBetween(a,b,list){
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,far=Math.hypot(dx,dy,dz);let sum=0;
    if(far<1e-6)return 0;
    for(const c of list){
      const x=c.x-a.x,y=c.y-a.y,z=c.z-a.z,mid=(x*dx+y*dy+z*dz)/far,off=x*x+y*y+z*z-mid*mid,R2=c.radius*c.radius;
      if(off>=R2)continue;
      const half=Math.sqrt(R2-off),u=Math.max(mid-half,0)-mid,v=Math.min(mid+half,far)-mid;
      if(v>u)sum+=c.density*((1-off/R2)*(v-u)-(v*v*v-u*u*u)/(3*R2));
    }
    return sum;
  }
  const hidden=(a,b,list)=>list.length>0&&smokeBetween(a,b,list)>CLOUD.hides;

  /* ---- the blast ---- */
  const strength=d=>d>=BLAST.reach?0:BLAST.damage*(d<=BLAST.full?1:1-(d-BLAST.full)/(BLAST.reach-BLAST.full));
  /** at.power: against a frag's, for a barrel that goes up. Damage to a body standing at `p` and `height` tall. `clear(from,to)` is whether nothing solid is
   *  between. Four heights are checked, so half a body behind a crate takes half the damage. */
  function blastDamage(at,p,height,clear){
    const from={x:at.x,y:at.y+BLAST.raise,z:at.z},near=clamp(from.y,p.y,p.y+height);
    const s=strength(Math.hypot(p.x-from.x,near-from.y,p.z-from.z))*(at.power||1);let seen=0;
    if(s)for(const part of [.12,.38,.65,.92])if(clear(from,{x:p.x,y:p.y+height*part,z:p.z}))seen++;
    return s*seen/4;
  }

  /* ---- everything thrown ---- */
  const cm=v=>Math.round(v*100)/100||0;
  /* ray(origin,dir,range) gives {distance,normal} of the first solid thing, or null.
   * onBlast({id,by,x,y,z}) runs when a frag goes off. */
  class Field{
    /** half: how far the map reaches from its middle, each way. */
    constructor({ray,onBlast=()=>{},half=30}){this.ray=ray;this.edge=half-.5;this.onBlast=onBlast;this.nextId=1;this.clear();}
    clear(){this.items=[];}
    /** What a new host knows of the old host's: smoke that is burning. Anything still in the air is lost. */
    restore(list){this.items=(list||[]).filter(i=>i.off).map(i=>({...i,rest:true}));this.nextId=Math.max(0,...(list||[]).map(i=>i.id))+1;}
    /** p: who throws, by yaw and pitch. */
    throwFrom(p,kind,by,tick){
      const cp=Math.cos(p.pitch),dir={x:-Math.sin(p.yaw)*cp,y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*cp};
      const eye={x:p.x,y:p.y+p.height*.92,z:p.z};
      // From the left hand, a little in front, unless a wall is there.
      const side={x:-Math.cos(p.yaw),z:Math.sin(p.yaw)},to={x:dir.x*.45+side.x*.18,y:dir.y*.45-.05,z:dir.z*.45+side.z*.18},n=Math.hypot(to.x,to.y,to.z);
      const wall=this.ray(eye,{x:to.x/n,y:to.y/n,z:to.z/n},n+BALL),k=wall?0:1;
      const item={id:this.nextId++,kind,by,off:false,at:tick+(kind===FRAG?BLAST.fuse:CLOUD.fuse),born:tick,rest:false,
        x:eye.x+to.x*k,y:eye.y+to.y*k,z:eye.z+to.z*k,
        vx:dir.x*THROW.speed+p.vx*THROW.carry,vy:dir.y*THROW.speed+THROW.lift+Math.max(0,p.vy)*THROW.carry,vz:dir.z*THROW.speed+p.vz*THROW.carry};
      return this.add(item);
    }
    add(item){
      this.items.push(item);
      // What is over goes first: a row of barrels may not take a live grenade out of the air.
      while(this.items.length>MAX_ITEMS){const n=this.items.findIndex(i=>i.off&&i.kind===FRAG&&i!==item);this.items.splice(Math.max(0,n),1);}
      return item;
    }
    /** A barrel that goes up is shown, heard and told of like a frag that has just gone off. onBlast isn't called for it. */
    burst({x,y,z},by,tick,power){return this.add({id:this.nextId++,kind:FRAG,by,off:true,at:tick,born:tick,rest:true,x,y,z,power});}
    step(tick){
      for(const i of this.items){
        if(i.off)continue;
        this.fly(i);
        // Smoke starts once it lies still; a frag waits for its fuse.
        if(tick>=i.at||i.kind===SMOKE&&i.rest&&tick-i.born>=CLOUD.least){
          i.off=true;i.at=tick;
          if(i.kind===SMOKE){const down=this.ray(i,{x:0,y:-1,z:0},40);i.y=down?Math.max(0,i.y-down.distance+BALL):BALL;}
          else this.onBlast(i);
        }
      }
      this.items=this.items.filter(i=>!i.off||tick-i.at<(i.kind===FRAG?BLAST.shown:CLOUD.burn));
      const burning=this.items.filter(i=>i.off&&i.kind===SMOKE);
      if(burning.length>CLOUD.most){const old=new Set(burning.slice(0,-CLOUD.most));this.items=this.items.filter(i=>!old.has(i));}
    }
    /** One 60th of a second, with up to three bounces in it. */
    fly(i){
      if(i.rest)return;
      i.vy+=GRAVITY*DT;
      let left=DT;
      for(let n=0;n<3&&left>1e-5;n++){
        const speed=Math.hypot(i.vx,i.vy,i.vz);if(speed<1e-4)break;
        const dir={x:i.vx/speed,y:i.vy/speed,z:i.vz/speed},far=speed*left,hit=this.ray(i,dir,far+BALL);
        const go=hit?Math.max(0,Math.min(far,hit.distance-BALL)):far;
        i.x+=dir.x*go;i.y+=dir.y*go;i.z+=dir.z*go;left-=go/speed;
        let N=hit&&hit.distance<=far+BALL?hit.normal:null;
        // The yard's own floor and edges, wherever there is no wall to hit.
        if(!N&&i.y<=BALL&&i.vy<0)N={x:0,y:1,z:0};
        else if(!N&&Math.abs(i.x)>=this.edge&&i.x*i.vx>0)N={x:-Math.sign(i.x),y:0,z:0};
        else if(!N&&Math.abs(i.z)>=this.edge&&i.z*i.vz>0)N={x:0,y:0,z:-Math.sign(i.z)};
        if(!N)break;
        const into=i.vx*N.x+i.vy*N.y+i.vz*N.z;if(into>=0)break;
        const keep=N.y>.7?.62:.78,back=-into*(N.y>.7?.36:.45);
        i.vx=(i.vx-N.x*into)*keep+N.x*back;i.vy=(i.vy-N.y*into)*keep+N.y*back;i.vz=(i.vz-N.z*into)*keep+N.z*back;
        if(N.y>.7&&Math.hypot(i.vx,i.vy,i.vz)<.9){i.rest=true;i.vx=i.vy=i.vz=0;break;}
      }
      i.x=clamp(i.x,-this.edge,this.edge);i.z=clamp(i.z,-this.edge,this.edge);i.y=Math.max(BALL,i.y);
    }
    /** What everyone is sent. `at` is the tick it goes off, or went off. */
    list(){return this.items.map(({id,kind,off,at,x,y,z})=>({id,kind,off,at,x:cm(x),y:cm(y),z:cm(z)}));}
  }

  /* ---- on screen ---- */
  /* Draws the list a little behind the host, like the other players, so flight is even
   * however snapshots arrive. */
  class View{
    constructor(delayTicks=0){this.delay=delayTicks;this.clear();}
    clear(){this.frames=[];this.off=-Infinity;this.tick=0;}
    push(tick,list,now){
      const last=this.frames.at(-1);if(last&&tick<=last.tick)return;
      this.off=Math.max(this.off-.004,tick-now*.06);
      this.frames.push({tick,list:list||[]});if(this.frames.length>24)this.frames.shift();
    }
    /** {tick, list} for a frame drawn at `now` (milliseconds). */
    at(now){
      const f=this.frames;if(!f.length)return {tick:0,list:[]};
      const tick=this.tick=Math.max(this.tick,Math.min(f.at(-1).tick,now*.06+this.off-this.delay));
      let n=f.findIndex(x=>x.tick>=tick);if(n<0)n=f.length-1;
      const b=f[n],a=f[Math.max(0,n-1)],t=a===b?1:clamp((tick-a.tick)/(b.tick-a.tick),0,1);
      return {tick,list:b.list.map(i=>{const was=i.off?null:a.list.find(o=>o.id===i.id);
        return was?{...i,x:was.x+(i.x-was.x)*t,y:was.y+(i.y-was.y)*t,z:was.z+(i.z-was.z)*t}:i;})};
    }
  }
  /* A blast is told of like a shot, numbered well above any gun's shots. */
  const BLAST_SEQ=1e9,blastSeq=id=>BLAST_SEQ+id,isBlast=seq=>seq>=BLAST_SEQ;
  return Object.freeze({GEAR,FRAG,SMOKE,validGear,SUPPLY,THROW,HEAL,REGEN,regrow,BLAST,CLOUD,MAX_ITEMS,cloudAt,clouds,smokeBetween,hidden,blastDamage,Field,View,blastSeq,isBlast});
});
