/* Glass that shatters, lamps that can be shot out, and red barrels that explode.
 *
 * A map has one numbered list of such things, which is the same on every computer. The host (or the
 * page, in the mission against the squad) owns a Breaker, which decides what breaks. Everyone else is
 * only sent which numbers are broken, in every snapshot, so a lost packet, a late arrival or a change
 * of host never leaves anyone with another match than the rest. What breaking looks and sounds like
 * is in breakables-view.js.
 *
 * A thing: {kind:'glass'|'lamp'|'fuel', minX,maxX,minY,maxY,minZ,maxZ}. Glass and lamps never stop a
 * bullet, a player or a view: they are only noticed being passed. A barrel ('fuel') does stop them, by
 * its place in the map's own lists, until it is gone.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdBreakables=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MOST=256,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  /* holds: how much damage a barrel takes before it goes up: two rounds of a rifle, one of anything heavy.
   * wait: ticks until it does, and until a barrel next to another follows it. power: of its blast, against a
   * frag's. near: how far a blast sets off barrels, breaks lamps and breaks glass, in metres. */
  const FUEL=Object.freeze({holds:45,wait:2,chain:9,power:.8,lift:.45}),NEAR=Object.freeze({fuel:3,lamp:4,glass:6});
  const HEARD=Object.freeze({glass:9,lamp:5});   // how far guards hear it, in metres

  /** How far along a ray a thing begins, or Infinity. Starting inside one counts as 0. */
  function enters(t,o,d){
    let near=0,far=Infinity;
    for(const [k,lo,hi] of [['x',t.minX,t.maxX],['y',t.minY,t.maxY],['z',t.minZ,t.maxZ]]){
      if(t.kind==='fuel'&&k!=='y')continue;
      if(Math.abs(d[k])<1e-9){if(o[k]<lo||o[k]>hi)return Infinity;continue;}
      const a=(lo-o[k])/d[k],b=(hi-o[k])/d[k];near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
    }
    if(t.kind==='fuel'){ // round, so that a bullet past its edge doesn't count
      const r=(t.maxX-t.minX)/2,x=o.x-(t.minX+t.maxX)/2,z=o.z-(t.minZ+t.maxZ)/2,a=d.x*d.x+d.z*d.z,b=x*d.x+z*d.z,c=x*x+z*z-r*r;
      if(a<1e-9){if(c>0)return Infinity;}
      else{const q=b*b-a*c;if(q<0)return Infinity;near=Math.max(near,(-b-Math.sqrt(q))/a);far=Math.min(far,(-b+Math.sqrt(q))/a);}
    }
    return near<=far?near:Infinity;
  }
  const middle=t=>({x:(t.minX+t.maxX)/2,y:(t.minY+t.maxY)/2,z:(t.minZ+t.maxZ)/2});
  /** From a point to the nearest part of a thing. */
  const gap=(t,p)=>Math.hypot(p.x-clamp(p.x,t.minX,t.maxX),p.y-clamp(p.y,t.minY,t.maxY),p.z-clamp(p.z,t.minZ,t.maxZ));
  /** What a straight line from `o` passes within `reach`: [[how far, number]], nearest first. */
  function passed(things,o,d,reach,kinds){
    const out=[];
    things.forEach((t,n)=>{if(kinds&&!kinds.includes(t.kind))return;const far=enters(t,o,d);if(far<=reach+.06)out.push([far,n]);});
    return out.sort((a,b)=>a[0]-b[0]);
  }

  /* ---- the list of broken ones, as sent: two hex digits for every eight things, without the empty end ---- */
  const MASK=/^(?:[0-9a-f]{2}){1,32}$/;
  const validMask=s=>typeof s==='string'&&MASK.test(s)&&!s.endsWith('00');
  function toMask(numbers){
    const b=[];for(const n of numbers)b[n>>3]=(b[n>>3]||0)|1<<(n&7);
    return Array.from(b,v=>(v||0).toString(16).padStart(2,'0')).join('');
  }
  function fromMask(s){
    const out=new Set();if(validMask(s))for(let i=0;i<s.length/2;i++){const v=parseInt(s.slice(i*2,i*2+2),16);for(let k=0;k<8;k++)if(v>>k&1)out.add(i*8+k);}
    return out;
  }

  /* setGone(n,yes): take a thing out of the map, or put it back.
   * onBreak({n,kind,at,by,tick}): it has just broken. A barrel is out of the way by then, and it is up
   * to the caller to do the harm of its blast and to tell this Breaker of it with blast(). */
  class Breaker{
    constructor({things=[],setGone=()=>{},onBreak=()=>{}}={}){Object.assign(this,{things,setGone,onBreak});this.was=new Map();this.clear();}
    /** Everything whole again. */
    clear(){for(const n of this.broken||[])this.setGone(n,false);this.broken=new Set();this.hurt=new Map();this.fuses=new Map();this.was.clear();this.text='';}
    /** What a new host knows of the old one's match. */
    restore(mask){this.clear();for(const n of fromMask(mask))if(n<this.things.length){this.broken.add(n);this.setGone(n,true);}this.text=toMask(this.broken);}
    /** For a snapshot: '' while nothing is broken. */
    mask(){return this.text;}
    smash(n,by,tick){
      if(this.broken.has(n))return;
      const t=this.things[n];this.broken.add(n);this.text=toMask(this.broken);this.setGone(n,true);
      this.onBreak({n,kind:t.kind,at:middle(t),by,tick});
    }
    /** A barrel will go up in `wait` ticks. */
    light(n,by,at){const f=this.fuses.get(n);if(!this.broken.has(n)&&(!f||f.at>at))this.fuses.set(n,{at,by:f?.by??by});}
    /** A bullet went `reach` metres from `o`. by: whose, or 'ai', which sets off no barrels. */
    shot(o,d,reach,{damage=0,by='ai',tick=0}={}){
      for(const [,n] of passed(this.things,o,d,reach)){
        if(this.broken.has(n))continue;
        if(this.things[n].kind!=='fuel'){this.smash(n,by,tick);continue;}
        if(by==='ai')continue;
        const sum=(this.hurt.get(n)||0)+damage;this.hurt.set(n,sum);
        if(sum>=FUEL.holds)this.light(n,by,tick+FUEL.wait);
      }
    }
    /** Something went off at `at`. clear(a,b): is there nothing solid between? Only barrels hide behind things. */
    blast(at,{by='ai',tick=0,clear=()=>true}={}){
      const from={x:at.x,y:at.y+.3,z:at.z};
      this.things.forEach((t,n)=>{
        if(this.broken.has(n)||gap(t,from)>NEAR[t.kind])return;
        if(t.kind!=='fuel')this.smash(n,by,tick);
        else if(gap(t,from)<1||clear(from,{...middle(t),y:t.maxY+.05}))this.light(n,by,tick+FUEL.chain);
      });
    }
    /** Once a tick. items: what has been thrown; bodies: [{id,x,y,z,height}] of those alive. */
    step(tick,{items=[],bodies=[]}={}){
      for(const i of items){
        const from=this.was.get(i.id);if(i.off){this.was.delete(i.id);continue;}
        this.was.set(i.id,{x:i.x,y:i.y,z:i.z});if(!from)continue;
        const x=i.x-from.x,y=i.y-from.y,z=i.z-from.z,far=Math.hypot(x,y,z);if(far<1e-4)continue;
        for(const [,n] of passed(this.things,from,{x:x/far,y:y/far,z:z/far},far,['glass','lamp']))this.smash(n,i.by,tick);
      }
      if(this.was.size>40)this.was.clear();
      if(bodies.length)this.things.forEach((t,n)=>{
        if(t.kind!=='glass'||this.broken.has(n))return;
        for(const b of bodies)if(b.y+b.height>t.minY+.05&&b.y<t.maxY-.05&&Math.hypot(b.x-clamp(b.x,t.minX,t.maxX),b.z-clamp(b.z,t.minZ,t.maxZ))<.2){this.smash(n,b.id,tick);return;}
      });
      for(const [n,f] of [...this.fuses])if(tick>=f.at&&this.fuses.delete(n))this.smash(n,f.by,tick);
    }
  }

  /* ---- taking things out of the map ---- */
  const FAR_BELOW=1000;
  /** parts[n]: [{box,mesh,at}] of thing n: its collider, and its place in an InstancedMesh. Shared by
   *  the page and the match worker, whose maps are made of different objects. */
  function remover(parts){
    const gone=new Set(),kept=new Map();
    return (n,yes)=>{
      if(!parts[n]?.length||gone.has(n)===yes)return;
      yes?gone.add(n):gone.delete(n);
      for(const {box,mesh,at} of parts[n]){
        // A plain barrel can stand on two red ones. It is back once neither is gone.
        const key=mesh||box;if(!kept.has(key))kept.set(key,new Map());
        const by=kept.get(key),users=by.get(at||0)||new Set(),was=users.size;yes?users.add(n):users.delete(n);by.set(at||0,users);
        if(!!was===!!users.size)continue;
        if(box){const s=yes?-FAR_BELOW:FAR_BELOW;box.minY+=s;box.maxY+=s;}
        if(mesh){mesh.instanceMatrix.array[at*16+13]+=yes?-FAR_BELOW:FAR_BELOW;mesh.instanceMatrix.needsUpdate=true;}
      }
    };
  }
  return Object.freeze({MOST,FUEL,NEAR,HEARD,enters,passed,gap,middle,validMask,toMask,fromMask,Breaker,remover});
});
