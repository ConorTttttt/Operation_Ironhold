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
  /** Dark coated steel: cloudy, with fine scratches along the blade. u runs along it, v across. */
  function coating(THREE){
    const c=document.createElement('canvas');c.width=512;c.height=128;const g=c.getContext('2d');
    let n=7;const r=()=>(n=(n*16807)%2147483647)/2147483647; // the same blade every time
    g.fillStyle='#b4b4b4';g.fillRect(0,0,512,128);
    for(let i=0;i<260;i++){const x=r()*512,y=r()*128,s=6+r()*26,d=g.createRadialGradient(x,y,0,x,y,s),v=r()<.5?0:255;
      d.addColorStop(0,`rgba(${v},${v},${v},.07)`);d.addColorStop(1,`rgba(${v},${v},${v},0)`);g.fillStyle=d;g.fillRect(x-s,y-s,2*s,2*s);}
    for(let i=0;i<150;i++){const x=r()*512,y=r()*128,l=10+r()*70;g.strokeStyle=`rgba(255,255,255,${.05+r()*.22})`;g.lineWidth=.5+r()*.6;
      g.beginPath();g.moveTo(x,y);g.lineTo(x+l,y+(r()-.5)*12);g.stroke();}
    const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t;
  }
  /** A flat-sided surface through rows of points [x,y,z]. side: 1 if it faces +x, -1 if -x. */
  function skin(THREE,rows,side){
    const at=[],uv=[],put=p=>{at.push(...p);uv.push(-p[2]*8,p[1]*32);};
    for(let i=1;i<rows.length;i++)for(let j=1;j<rows[i].length;j++){
      const [a,b,c,d]=[rows[i-1][j-1],rows[i][j-1],rows[i][j],rows[i-1][j]];for(const p of side>0?[a,b,c,a,c,d]:[a,c,b,a,d,c])put(p);}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(at,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.computeVertexNormals();return g;
  }
  /** Real size, 28 cm: the blade points along -z with its edge down, and the grip is at the middle. */
  function model(THREE){
    if(!shapes){
      const mat=(color,roughness,metalness,o)=>new THREE.MeshStandardMaterial({color:new THREE.Color(color).convertSRGBToLinear(),roughness,metalness,...o});
      const coat=mat(0x6f7478,.46,.30,{map:coating(THREE)}),edge=mat(0xc3c9cd,.28,.35);
      const dark=mat(0x303336,.5,.3),leather=mat(0x3f2b1f,.78,0);
      // Cuts across the blade from the guard (k=0) to the point (k=1). The back is straight, then dips to the
      // point; the edge curves up to meet it. f: the groove along the flat, which fades out.
      const LONG=.152,N=30,sides=[[],[]],bevels=[[],[]];
      for(let i=0;i<=N;i++){
        const k=i/N,z=-.063-LONG*k,tip=Math.max(0,(k-.60)/.40),top=.0125-.0125*Math.pow(tip,1.7)*.95,low=-.0135+.0140*Math.pow(tip,2.1);
        const tall=top-low,thick=.0022*(1-.80*tip*tip),f=.0009*Math.min(1,Math.max(0,(.62-k)/.06))*Math.min(1,Math.max(0,(k-.05)/.05));
        const grind=low+tall*.50,start=low+Math.min(.0034,tall*.3);
        for(const [n,s] of [[0,1],[1,-1]]){
          const y1=top-tall*.13,y2=top-tall*.34;
          sides[n].push([[0,top,z],[s*thick,top-.0004,z],[s*thick,y1,z],[s*(thick-f),y1-tall*.03,z],[s*(thick-f),y2+tall*.03,z],[s*thick,y2,z],[s*thick,grind,z],[s*thick*.42,start,z]]);
          bevels[n].push([[s*thick*.42,start,z],[0,low,z]]);
        }
      }
      const oval=(points,turns=20)=>new THREE.LatheGeometry(points.map(([r,z])=>new THREE.Vector2(r,z)),turns).rotateX(Math.PI/2).scale(.80,1.14,1);
      // Stacked rings with a groove between them, a little fuller in the middle.
      const grip=[],RINGS=15,FROM=-.053,TO=.049,step=(TO-FROM)/RINGS;
      for(let i=0;i<RINGS;i++){const z=FROM+i*step,r=.0118+.0011*Math.sin(Math.PI*(i+.5)/RINGS);grip.push([r-.0009,z],[r,z+step*.2],[r,z+step*.8],[r-.0009,z+step*.98]);}
      const plate=new THREE.Shape();plate.absellipse(0,-.001,.0095,.0225,0,Math.PI*2);
      const guard=new THREE.ExtrudeGeometry(plate,{depth:.0036,bevelEnabled:true,bevelThickness:.0011,bevelSize:.0011,bevelSegments:2,curveSegments:16}).translate(0,0,-.0618);
      const pommel=oval([[0,.0485],[.0128,.0485],[.0142,.0500],[.0142,.0585],[.0126,.0605],[.0050,.0610],[0,.0610]]);
      shapes=[...sides.map((r,i)=>[skin(THREE,r,i?-1:1),coat]),...bevels.map((r,i)=>[skin(THREE,r,i?-1:1),edge]),[guard,dark],[oval(grip),leather],[pommel,dark]];
    }
    const g=new THREE.Group();for(const [geometry,material] of shapes)g.add(new THREE.Mesh(geometry,material));
    return g;
  }
  return Object.freeze({KNIFE,off,isBehind,strike,damageOf,stabSeq,model});
});
