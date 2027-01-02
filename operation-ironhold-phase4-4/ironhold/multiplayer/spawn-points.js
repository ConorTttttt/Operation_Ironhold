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
  /** Open floor that can be walked to from the old spawn, never a sealed-off pen. Worked out once for each map. */
  const floors=new WeakMap();
  function reachable(world,body,from){
    const key=[body.radius,body.standHeight,from.x,from.z].join();let known=floors.get(world);if(!known)floors.set(world,known=new Map());
    if(!known.has(key))known.set(key,flood(world,body,from));return known.get(key);
  }
  function flood(world,{radius,standHeight},from){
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
  /** Look down the longest open line, preferring `middle`, which is towards the middle of the yard unless given. */
  function facing(world,p,middle=Math.atan2(p.x,p.z)){
    let yaw=middle,best=-Infinity;
    for(let i=0;i<16;i++){
      const a=middle+(i<9?i:i-16)*Math.PI/8,dir={x:-Math.sin(a),y:0,z:-Math.cos(a)};
      const score=Math.min(20,world.worldRayDistance({x:p.x,y:EYE,z:p.z},dir,20))+8*Math.cos(a-middle);
      if(score>best+1e-6){best=score;yaw=a;}
    }
    return Math.atan2(Math.sin(yaw),Math.cos(yaw));
  }
  /** The way a teammate is looking, or near it, if it isn't at a wall. Much quicker than facing(), as the match goes on meanwhile. */
  function outlook(world,p,yaw){
    for(const turn of [0,1,-1,2,-2,3,-3]){
      const a=yaw+turn*Math.PI/4;if(world.worldRayDistance({x:p.x,y:EYE,z:p.z},{x:-Math.sin(a),y:0,z:-Math.cos(a)},6)>=6)return Math.atan2(Math.sin(a),Math.cos(a));
    }
    return facing(world,p);
  }
  /** Is there room to stand here, on the ground? */
  function roomy(world,body,p){
    if(world.blocked(p.x,p.z,.05,body.standHeight+.2,ROOM))return false;
    const ground=world.groundAt(p.x,p.z,.5);
    return (ground===null||Math.abs(ground)<.05)&&world.ceilingAt(p.x,p.z,1)>body.standHeight+.3;
  }
  /* Choosing where a new life starts. Every place on a list of candidates gets a score, as in most shooters, and the best
   * that is really out of sight is taken. What counts, in points:
   *   danger  how much of where the enemies are, or could run to within AHEAD metres, looks onto it or the steps around it
   *   grave   how near and how recent the last deaths on the same side were, so nobody is fed into the same trap
   *   near    how short the walk to a living teammate is
   *   apart   being further than that walk from every teammate, which only a bad place beside them makes up for
   *   far     how far the nearest enemy is, up to FAR metres
   *   pocket  being in a corner with only one narrow way out
   *   luck    a little chance, so that it can't be predicted */
  const PICK=Object.freeze({danger:18,grave:3,near:3,apart:4,far:4,pocket:1.5,luck:.6}),AHEAD=[[4,.8],[9,.5]],FAR=35,MATE=32,GRAVE=12,
    TRIES=16,CANDIDATES=90,FINAL=16,STEPS=[[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.5],[1,-1,1.5],[-1,1,1.5],[-1,-1,1.5]];
  function chooser(world,body,from={x:0,z:24}){
    const {side:SIDE,at,cell}=grid(world),open=new Uint8Array(SIDE*SIDE),wall=new Uint8Array(SIDE*SIDE),floor=reachable(world,body,from);
    for(const p of floor)open[cell(p.z)*SIDE+cell(p.x)]=1;
    // What is in the way of someone's eyes, as squares: rough, but thousands of times quicker than a real ray.
    for(let j=0;j<SIDE;j++)for(let i=0;i<SIDE;i++)wall[j*SIDE+i]=!open[j*SIDE+i]&&world.blocked(at(i),at(j),EYE-.08,EYE+.08,.1)?1:0;
    const spot=n=>({x:at(n%SIDE),z:at(Math.floor(n/SIDE))}),gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    const looks=(a,b)=>{ // squares a and b
      const ax=a%SIDE,az=(a-ax)/SIDE,bx=b%SIDE,dx=bx-ax,dz=(b-bx)/SIDE-az,n=Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))*1.25),x=dx/n,z=dz/n;
      for(let k=1,i=ax+x+.5,j=az+z+.5;k<n;k++,i+=x,j+=z)if(wall[(j|0)*SIDE+(i|0)])return false;
      return true;
    };
    /** The open floor nearest to someone, or -1. For someone upstairs it is the floor below. */
    function under(p){
      let best=-1,least=2.5;
      for(let j=cell(p.z)-5;j<=cell(p.z)+5;j++)for(let i=cell(p.x)-5;i<=cell(p.x)+5;i++){
        const d=Math.hypot(at(i)-p.x,at(j)-p.z);if(i>=0&&j>=0&&i<SIDE&&j<SIDE&&open[j*SIDE+i]&&d<least){least=d;best=j*SIDE+i;}
      }
      return best;
    }
    const cost=new Uint16Array(SIDE*SIDE).fill(65535),EAST=STEPS.map(t=>t[0]),BY=STEPS.map(t=>t[0]+t[1]*SIDE),LONG=STEPS.map(t=>t[2]*2);let touched=[];
    /** Every square within max metres' walk, as rings by half squares walked. */
    function walk(starts,max){
      for(const n of touched)cost[n]=65535;
      touched=[...starts];const rings=[[...starts]],most=max/STEP*2;for(const n of starts)cost[n]=0;
      for(let d=0;d<rings.length;d++){
        const ring=rings[d]||=[];let kept=0;
        for(const n of ring){
          if(cost[n]!==d)continue;
          ring[kept++]=n;const i=n%SIDE;
          for(let k=0;k<8;k++){
            const a=EAST[k],m=n+BY[k],c=d+LONG[k];
            if(c>most||m<0||m>=open.length||!open[m]||c>=cost[m]||i+a<0||i+a>=SIDE||k>3&&!(open[n+a]&&open[m-a]))continue;
            if(cost[m]===65535)touched.push(m);cost[m]=c;(rings[c]||=[]).push(m);
          }
        }
        ring.length=kept;
      }
      return rings;
    }
    /** Where an enemy is and could soon be, as [square, weight]. */
    function views(foe){
      const n=under(foe);if(n<0)return [];
      const rings=walk([n],AHEAD.at(-1)[0]),out=[[n,1]];
      for(const [m,w] of AHEAD){const ring=rings[Math.round(m/STEP*2)]||[],some=Math.min(5,ring.length);
        for(let k=0;k<some;k++)out.push([ring[Math.floor(k*ring.length/some)],w]);}
      return out;
    }
    const pockets=new Map();
    /** Whether the only way out of here is a narrow one. */
    function pocket(n){
      if(!pockets.has(n)){const edge=walk([n],7).slice(24).flat();pockets.set(n,edge.length<14);}
      return pockets.get(n);
    }
    const around=[[0,0],[5,0],[-5,0],[0,5],[0,-5]];
    /** A place for a new life, or null when none is allowed and out of sight.
     *  mates, foes: who is standing where. graves: [{x,z,k}], k from 1 when new to 0 when forgotten.
     *  places: more places that will do. max: furthest walk from a teammate. allow(p): a quick check. seen(p): a real one. */
    return ({mates=[],foes=[],graves=[],places=[],min=3,max=MATE,allow=()=>true,seen=()=>false,random=Math.random})=>{
      const near=new Map(),starts=mates.map(under).filter(n=>n>=0);
      if(starts.length)walk(starts,max).forEach((ring,d)=>{if(d*STEP/2>=min)for(const n of ring)near.set(n,d*STEP/2);});
      const list=[...near.keys()].filter(n=>allow(spot(n)));
      for(let k=0;k<CANDIDATES&&k<list.length;k++){const i=k+Math.floor(random()*(list.length-k));[list[k],list[i]]=[list[i],list[k]];}
      list.length=Math.min(list.length,CANDIDATES);
      for(const p of places)if(allow(p))list.push(cell(p.z)*SIDE+cell(p.x));
      if(!list.length)return null;
      // Only the enemies nearest to the candidates are looked at closely.
      const mid=spot(list[0]),watch=[...foes].sort((a,b)=>gap(a,mid)-gap(b,mid)).slice(0,5).map(views).filter(v=>v.length);
      const danger=(n,steps)=>{
        let safe=1;
        for(const list of watch){let all=0,on=0;
          for(const [v,w] of list)for(const m of steps){const k=m===n?w*2:w;all+=k;if(looks(v,m))on+=k;}
          safe*=1-on/(all||1);}
        return 1-safe;
      };
      const score=(n,p,d)=>{
        const grave=Math.max(0,...graves.map(g=>g.k*(1-gap(g,p)/GRAVE))),mate=near.has(n)?1-near.get(n)/max:0;
        return (near.size&&!near.has(n)?-PICK.apart:0)-PICK.danger*d-PICK.grave*grave+PICK.near*mate+PICK.far*Math.min(1,...foes.map(f=>gap(f,p)/FAR))+PICK.luck*random();
      };
      // All of them by the place itself, and then the better ones again with the steps around it.
      const good=list.map(n=>{const p=spot(n);return {n,p,s:score(n,p,danger(n,[n]))};}).sort((a,b)=>b.s-a.s).slice(0,FINAL);
      for(const g of good)g.s=score(g.n,g.p,danger(g.n,around.map(([a,b])=>g.n+a+b*SIDE).filter(m=>open[m]&&looks(g.n,m))));
      good.sort((a,b)=>b.s-a.s);
      for(const g of good.slice(0,8))if(pocket(g.n))g.s-=PICK.pocket;
      good.sort((a,b)=>b.s-a.s);
      let tries=TRIES;
      for(const {n,p} of good){
        if(!roomy(world,body,p))continue;
        if(!tries--)break;
        if(seen(p))continue;
        const mate=near.has(n)&&mates.reduce((a,b)=>gap(b,p)<gap(a,p)?b:a),given=places.find(q=>q.x===p.x&&q.z===p.z);
        return {x:p.x,y:0,z:p.z,yaw:mate?outlook(world,p,mate.yaw||0):given?.yaw??facing(world,p)};
      }
      return null;
    };
  }
  /** Up to COUNT clear places on the ground, or MORE on a large map, as spread out as it allows.
   *  within: none further than this from the middle, in x or z. */
  function findSpawnPoints(world,body,from={x:0,z:24},within=Infinity){
    const count=world.half>30&&within===Infinity?MORE:COUNT;
    const open=reachable(world,body,from).filter(p=>Math.max(Math.abs(p.x),Math.abs(p.z))<=within&&roomy(world,body,p));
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
  /** Where two teams start: the two places furthest apart on foot, up to LONG_WAY metres, not in sight of each other, and as far from
   *  `middle`, when there is a place to fight over, as each other. Null when there are not two. */
  const LONG_WAY=85;
  function findEnds(world,body,places,middle=null,from={x:0,z:24}){
    const g=grid(world),has=new Set(reachable(world,body,from).map(p=>g.cell(p.z)*g.side+g.cell(p.x))),see=sight(world);
    const to=places.map(p=>walkFrom(p,has,g));let best=null,most=-Infinity;
    places.forEach((a,i)=>{for(let j=0;j<i;j++){
      const b=places[j],way=to[i](b),score=Math.min(way,LONG_WAY+(way-LONG_WAY)*-.3)-(middle?Math.abs(to[i](middle)-to[j](middle))*1.5:0);
      if(Number.isFinite(score)&&score>most&&!see(a,b)){most=score;best=[a,b];}
    }});
    return best;
  }
  /** Up to `count` open circles of floor for modes that need a place to fight over, the one
   *  nearest the middle first and then as far from each other as the map allows. to(place) is how
   *  far it is to walk there. */
  /** The map's own zones, each moved to the nearest of the `places` that will do within 1.5 m, or null when that leaves too few. */
  function chosen(zones,places){
    if(!zones)return null;
    const good=places(),out=[];
    for(const [x,z] of zones){
      let best=null,gap=1.51;for(const p of good){const d=Math.hypot(p.x-x,p.z-z);if(d<gap){gap=d;best=p;}}
      if(best&&!out.includes(best))out.push(best);
    }
    return out.length<4?null:out;
  }
  const ZONE=Object.freeze({radius:3,count:8,apart:9,open:.72,covered:.55}); // the share of the circle that is floor; covered: for the map's own, which have cover in them
  function findZones(world,body,from={x:0,z:24},within=Infinity){
    const g=grid(world),{edge:EDGE,side:SIDE,cell}=g,floor=reachable(world,body,from),has=new Set(floor.map(p=>cell(p.z)*SIDE+cell(p.x))),r=Math.round(ZONE.radius/STEP),round=[];
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++)if(Math.hypot(i,j)<=r)round.push([i,j]);
    const fit=open=>floor.filter(p=>{
      if(Math.max(Math.abs(p.x),Math.abs(p.z))>Math.min(within,EDGE-ZONE.radius))return false;
      const i=cell(p.x),j=cell(p.z);
      if(round.filter(([a,b])=>has.has((j+b)*SIDE+i+a)).length<round.length*open)return false;
      const ground=world.groundAt(p.x,p.z,.5);
      return (ground===null||Math.abs(ground)<.05)&&!world.blocked(p.x,p.z,.05,body.standHeight+.2,ROOM)&&world.ceilingAt(p.x,p.z,1)>body.standHeight+.3;
    });
    const good=chosen(world.zones,()=>fit(ZONE.covered))||fit(ZONE.open);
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
  /** Whether someone standing at a could see someone standing at b. */
  const sight=world=>(a,b)=>{
    const d={x:b.x-a.x,y:(b.y||0)-(a.y||0),z:b.z-a.z},n=Math.hypot(d.x,d.y,d.z);if(n<.5)return true;
    return world.worldRayDistance({x:a.x,y:(a.y||0)+EYE,z:a.z},{x:d.x/n,y:d.y/n,z:d.z/n},n)>=n-.01;
  };
  /** Options for a squad against the computer, who start where the mode says but come back beside each other. */
  const squadOptions=(world,body)=>({choose:chooser(world,body),canSee:sight(world)});
  /** Options for DuoHost: places to appear, whether two of them can see each other, and protection. */
  function duelOptions(world,body,rules='duel',players=2){
    const pair=players===2&&rules!=='survival'&&world.half>30,spawnPoints=findSpawnPoints(world,body,undefined,pair?PAIR:undefined);
    const zones=['duel','gungame'].includes(rules)?null:rules==='charge'&&fixedSites(world,body)||findZones(world,body,undefined,world.half>30?pair?PAIR:FOUR:undefined);
    return {spawnPoints,zones,ends:['duel','hold'].includes(rules)?findEnds(world,body,spawnPoints,zones?.[0]):null,protectTicks:PROTECT_TICKS,
      choose:chooser(world,body),canSee:sight(world)};
  }
  return Object.freeze({PAIR,FOUR,findSpawnPoints,findZones,findEnds,chooser,duelOptions,squadOptions,ZONE});
});
