/* Where players may appear in a duel. The crates and barrels differ from room to
 * room, so the places are worked out from the finished yard, not listed by hand.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdSpawns=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const STEP=.5,ROOM=.9,EYE=1.58,COUNT=14,MORE=22,APART=7,PROTECT_TICKS=120;
  /* With only two players, a large map would be mostly walking, so lives start within this far of its middle.
   * Places to fight over are within it too, and a little further out with more players. */
  const PAIR=26,FOUR=36;
  /** The squares a map is looked at in, which stop 2 m short of its ends. */
  const grid=world=>{const edge=(world.half||30)-2,side=Math.round(edge*2/STEP)+1;
    return {edge,side,at:i=>i*STEP-edge,cell:v=>Math.round((v+edge)/STEP)};};
  /** Open floor that can be walked to from the old spawn, never a sealed-off pen. */
  function reachable(world,{radius,standHeight},from){
    const {side:SIDE,at,cell}=grid(world);
    const free=new Uint8Array(SIDE*SIDE),seen=new Uint8Array(SIDE*SIDE);
    for(let j=0;j<SIDE;j++)for(let i=0;i<SIDE;i++)free[j*SIDE+i]=world.blocked(at(i),at(j),.3,standHeight-.05,radius)?0:1;
    const start=cell(from.z)*SIDE+cell(from.x);if(!free[start])return [];
    const queue=[start];seen[start]=1;
    for(let h=0;h<queue.length;h++){
      const i=queue[h]%SIDE,j=(queue[h]-i)/SIDE;
      for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const a=i+di,b=j+dj,n=b*SIDE+a;
        if(a<0||b<0||a>=SIDE||b>=SIDE||seen[n]||!free[n])continue;
        seen[n]=1;queue.push(n);
      }
    }
    return queue.map(n=>({x:at(n%SIDE),z:at(Math.floor(n/SIDE))}));
  }
  /** Look down the longest open line, preferring the middle of the yard. */
  function facing(world,p){
    const middle=Math.atan2(p.x,p.z);let yaw=middle,best=-Infinity;
    for(let i=0;i<16;i++){
      const a=middle+(i<9?i:i-16)*Math.PI/8,dir={x:-Math.sin(a),y:0,z:-Math.cos(a)};
      const score=Math.min(20,world.worldRayDistance({x:p.x,y:EYE,z:p.z},dir,20))+8*Math.cos(a-middle);
      if(score>best+1e-6){best=score;yaw=a;}
    }
    return Math.atan2(Math.sin(yaw),Math.cos(yaw));
  }
  /** Up to COUNT clear places on the ground, or MORE on a large map, as spread out as it allows.
   *  within: none further than this from the middle, in x or z. */
  function findSpawnPoints(world,body,from={x:0,z:24},within=Infinity){
    const count=world.half>30&&within===Infinity?MORE:COUNT;
    const open=reachable(world,body,from).filter(p=>{
      if(Math.max(Math.abs(p.x),Math.abs(p.z))>within)return false;
      if(world.blocked(p.x,p.z,.05,body.standHeight+.2,ROOM))return false;
      const ground=world.groundAt(p.x,p.z,.5);
      return (ground===null||Math.abs(ground)<.05)&&world.ceilingAt(p.x,p.z,1)>body.standHeight+.3;
    });
    if(!open.length)return [];
    // Start in the corner furthest out, then keep adding the place furthest from the rest.
    let next=open.reduce((a,b)=>Math.hypot(b.x,b.z)>Math.hypot(a.x,a.z)?b:a);
    const gap=open.map(()=>Infinity),out=[];
    while(out.length<count){
      out.push({x:next.x,y:0,z:next.z,yaw:facing(world,next)});
      let far=-1;
      open.forEach((p,i)=>{gap[i]=Math.min(gap[i],Math.hypot(p.x-next.x,p.z-next.z));if(far<0||gap[i]>gap[far])far=i;});
      if(gap[far]<APART)break;
      next=open[far];
    }
    return out;
  }
  /** How far it is to walk from one place to anywhere else on the ground, as a function of the other place. */
  function walkFrom(from,has,{side:SIDE,cell}){
    const cost=new Float32Array(SIDE*SIDE).fill(Infinity),rings=[[cell(from.z)*SIDE+cell(from.x)]];cost[rings[0][0]]=0;
    for(let d=0;d<rings.length;d++)for(const n of rings[d]||[]){ // tenths of a square: 10 straight on, 14 across
      if(cost[n]<d)continue;
      const i=n%SIDE,j=(n-i)/SIDE;
      for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
        if(!a&&!b||i+a<0||j+b<0||i+a>=SIDE||j+b>=SIDE||!has.has(n+a+b*SIDE)||a&&b&&!(has.has(n+a)&&has.has(n+b*SIDE)))continue;
        const m=n+a+b*SIDE,c=d+(a&&b?14:10);if(c<cost[m]){cost[m]=c;(rings[c]??=[]).push(m);}
      }
    }
    return p=>cost[cell(p.z)*SIDE+cell(p.x)]/10*STEP;
  }
  /** Up to `count` open circles of floor for modes that need a place to fight over, the one
   *  nearest the middle first and then as far from each other as the map allows. to(place) is how
   *  far it is to walk there. */
  const ZONE=Object.freeze({radius:3,count:8,apart:9,open:.72});
  function findZones(world,body,from={x:0,z:24},within=Infinity){
    const g=grid(world),{edge:EDGE,side:SIDE,cell}=g,floor=reachable(world,body,from),has=new Set(floor.map(p=>cell(p.z)*SIDE+cell(p.x))),r=Math.round(ZONE.radius/STEP),round=[];
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++)if(Math.hypot(i,j)<=r)round.push([i,j]);
    const good=floor.filter(p=>{
      if(Math.max(Math.abs(p.x),Math.abs(p.z))>Math.min(within,EDGE-ZONE.radius))return false;
      const i=cell(p.x),j=cell(p.z);
      if(round.filter(([a,b])=>has.has((j+b)*SIDE+i+a)).length<round.length*ZONE.open)return false;
      const ground=world.groundAt(p.x,p.z,.5);
      return (ground===null||Math.abs(ground)<.05)&&!world.blocked(p.x,p.z,.05,body.standHeight+.2,ROOM)&&world.ceilingAt(p.x,p.z,1)>body.standHeight+.3;
    });
    if(!good.length)return [];
    let next=good.reduce((a,b)=>Math.hypot(b.x,b.z)<Math.hypot(a.x,a.z)?b:a);
    const gap=good.map(()=>Infinity),out=[];
    while(out.length<ZONE.count){
      out.push({x:next.x,y:0,z:next.z});let far=0;
      good.forEach((p,i)=>{gap[i]=Math.min(gap[i],Math.hypot(p.x-next.x,p.z-next.z));if(gap[i]>gap[far])far=i;});
      if(gap[far]<ZONE.apart)break;
      next=good[far];
    }
    return out.map(z=>({...z,to:walkFrom(z,has,g)}));
  }
  /** The map's own two sites for Plant the charge, the same in every room, or null when it has none or one can't be walked to. */
  function fixedSites(world,body,from={x:0,z:24}){
    if(!world.sites)return null;
    const g=grid(world),has=new Set(reachable(world,body,from).map(p=>g.cell(p.z)*g.side+g.cell(p.x)));
    return world.sites.every(([x,z])=>has.has(g.cell(z)*g.side+g.cell(x)))?world.sites.map(([x,z])=>({x,y:0,z,to:walkFrom({x,z},has,g)})):null;
  }
  /** Options for DuoHost: places to appear, whether two of them can see each other, and protection. */
  function duelOptions(world,body,rules='duel',players=2){
    const pair=players===2&&rules!=='survival'&&world.half>30,spawnPoints=findSpawnPoints(world,body,undefined,pair?PAIR:undefined);
    return {spawnPoints,zones:['duel','gungame'].includes(rules)?null:rules==='charge'&&fixedSites(world,body)||findZones(world,body,undefined,world.half>30?pair?PAIR:FOUR:undefined),protectTicks:PROTECT_TICKS,canSee(a,b){
      const d={x:b.x-a.x,y:(b.y||0)-(a.y||0),z:b.z-a.z},n=Math.hypot(d.x,d.y,d.z);if(n<.5)return true;
      return world.worldRayDistance({x:a.x,y:(a.y||0)+EYE,z:a.z},{x:d.x/n,y:d.y/n,z:d.z/n},n)>=n-.01;
    }};
  }
  return Object.freeze({PAIR,FOUR,findSpawnPoints,findZones,duelOptions,ZONE});
});
