/* The depot: the inside of a freight warehouse, 44 by 56 m under one roof. South to north:
 *
 *   loading dock     open floor, containers, pallets, four shut dock doors. Co-op starts here.
 *   racking (west)   three rows of tall racks. You can shoot between the goods, and walk through four empty bays.
 *   sorting (middle) a conveyor to hide behind, overlooked from the gallery.
 *   offices (east)   two rooms and a passage, with the gallery and a control room on top.
 *   cold store       north-west: low, white and blue-lit.
 *   plant room       north-east: generators and tanks.
 *
 * Two flights of stairs reach the gallery: from the sorting floor by the dock, and from the plant room.
 * Nothing here is dealt at random, so a match is the same every time. All lamps are in the baked light:
 * after moving anything, work it out again (tools/art/light/README.md). */
(function(){
  'use strict';
  const X0=-22, X1=22, Z0=-28, Z1=28, ROOF=7, DECK=3.6;      // inner faces of the outer walls, and heights
  const WARM=[1,.86,.66], PALE=[1,.95,.86], COLD=[.70,.88,1], RED=[1,.12,.06];

  /* ---- lamps ---- */
  const high=[], strips=[];                                   // [x, y, z, strength, colour, turned]
  const grid=(xs,zs,f)=>{ for (const x of xs) for (const z of zs) f(x,z); };
  grid([-16.5,-5.5,5.5,16.5],[16.5,23.5],(x,z)=>high.push([x,5.7,z,19,WARM]));
  grid([-19.2,-15,-10.8],[-7,7],(x,z)=>high.push([x,5.9,z,11,WARM]));
  grid([-3.6,5.2],[-8.2,0,7.4],(x,z)=>high.push([x,5.7,z,17,PALE]));
  grid([1.5,9.5,16.5],[-16.2,-23.8],(x,z)=>high.push([x,5.7,z,15,WARM]));
  grid([12.4,18.6],[7,-.5,-7.5],(x,z)=>strips.push([x,3.22,z,z===-.5?2.6:4.2,PALE,1]));
  grid([12,18.6],[-8,8],(x,z)=>strips.push([x,6.2,z,5,PALE,0]));
  strips.push([17.7,6.25,0,4.5,PALE,0]);
  grid([-18.8,-13,-7.2],[-24.2,-15.8],(x,z)=>strips.push([x,4.1,z,6.5,COLD,1]));
  const exits=[[-3.5,5.17,12.36,0],[15.25,3.37,12.36,0],[-15,3.37,12.36,0],[4.75,4.67,-11.64,0],[-19.2,3.37,-11.64,0],[15.25,3.37,-12.36,PI()],[-3.64,3.77,-19.5,PI()/2]];
  function PI(){ return Math.PI; }
  const lamps=[
    ...high.map(([x,y,z,strength,color])=>({at:[x,y-.04,z],color,strength,radius:.24})),
    ...strips.flatMap(([x,y,z,strength,color,turned])=>[-.45,.45].map(d=>({at:[x+(turned?d:0),y-.07,z+(turned?0:d)],color,strength:strength/2,radius:.2}))),
    ...exits.map(([x,y,z,turn])=>({at:[x+Math.sin(turn)*.12,y,z+Math.cos(turn)*.12],color:RED,strength:.22,radius:.1,cone:180}))
  ];
  /* glass in the roof, [x0, x1, z0, z1], and high in the walls. The sun is low and comes from the south-west, so it lands
     about 9 m east and 7 m north of each. */
  const SKYLIGHTS=[[-14,-11.4,-6,8],[-7,-4.4,16.5,26.5],[9.6,11.4,-1,8],[.5,3,-21,-13.5]];

  function build(kit){
    const {THREE,MAT,TEX,scene,worldSolid,groundMesh,ceilMesh,mapRects,farOff,addCollider,addTurned,wayThrough,noWay,sRGB,cvs,finishTex,mergeGeoms}=kit;
    const PI=Math.PI;
    let seed=7;                                               // its own dice, so that the stock never changes
    const dice=()=>(seed=(seed*16807)%2147483647)/2147483647, between=(a,b)=>a+dice()*(b-a), one=a=>a[dice()*a.length|0];

    /* ---- materials ---- */
    const std=(name,o)=>{ const m=new THREE.MeshStandardMaterial({roughness:.8,metalness:.04,...o}); m.name=name; return m; };
    const paintTex=(size,draw)=>{ const [c,x]=cvs(size); draw(x,size); return finishTex(c,null,true); };
    const speckle=(x,S,n,dark)=>{ for (let i=0;i<n;i++){ x.fillStyle=`rgba(${dark},${between(.02,.10)})`; const r=between(1,7); x.fillRect(dice()*S,dice()*S,r*between(.4,2.4),r); } };
    /* ribbed steel sheets on the walls and under the roof: 2 m of it, ten ribs */
    const cladTex=paintTex(512,(x,S)=>{
      x.fillStyle='#b9bcb6'; x.fillRect(0,0,S,S);
      for (let i=0;i<10;i++){
        const a=i*S/10, g=x.createLinearGradient(a,0,a+S/10,0);
        for (const [at,c] of [[0,'rgba(0,0,0,.34)'],[.12,'rgba(0,0,0,.05)'],[.5,'rgba(255,255,255,.10)'],[.62,'rgba(255,255,255,.22)'],[.7,'rgba(0,0,0,.10)'],[1,'rgba(0,0,0,.34)']]) g.addColorStop(at,c);
        x.fillStyle=g; x.fillRect(a,0,S/10+1,S);
      }
      for (let i=0;i<26;i++){ const a=dice()*S; x.fillStyle=`rgba(70,52,36,${between(.03,.10)})`; x.fillRect(a,0,between(1,5),S); }
      speckle(x,S,300,'50,44,38');
      x.fillStyle='rgba(20,20,20,.45)'; for (let i=0;i<10;i++) for (const y of [.03,.53]) x.fillRect((i+.56)*S/10,y*S,4,4);       // screws
    });
    /* office walls: two colours with a line between, as tall as a storey */
    const plasterTex=paintTex(512,(x,S)=>{
      const at=1-1.15/3.3;
      x.fillStyle='#cfcabb'; x.fillRect(0,0,S,S); x.fillStyle='#7f9088'; x.fillRect(0,at*S,S,S); x.fillStyle='#4e5a55'; x.fillRect(0,at*S-5,S,9);
      speckle(x,S,500,'60,50,36'); x.fillStyle='rgba(40,34,26,.35)'; x.fillRect(0,S-16,S,16);
      for (let i=0;i<14;i++){ x.strokeStyle=`rgba(50,42,34,${between(.08,.25)})`; x.lineWidth=between(1,3); x.beginPath(); const a=dice()*S,b=S*between(.72,.9); x.moveTo(a,b); x.lineTo(a+between(-60,60),b+between(-8,8)); x.stroke(); }
    });
    const coldTex=paintTex(512,(x,S)=>{                       // insulated panels, 1.1 m wide
      x.fillStyle='#dfe5e6'; x.fillRect(0,0,S,S); speckle(x,S,160,'70,86,92');
      for (let i=0;i<3;i++){ x.fillStyle='rgba(60,76,84,.55)'; x.fillRect(i*S/3,0,4,S); x.fillStyle='rgba(255,255,255,.7)'; x.fillRect(i*S/3+4,0,3,S); }
      const g=x.createLinearGradient(0,S*.8,0,S); g.addColorStop(0,'rgba(90,110,118,0)'); g.addColorStop(1,'rgba(80,96,100,.35)'); x.fillStyle=g; x.fillRect(0,S*.8,S,S*.2);
    });
    const wrapTex=paintTex(512,(x,S)=>{                       // boxes seen through stretch film
      x.fillStyle='#d3d8d6'; x.fillRect(0,0,S,S);
      for (let j=0;j<4;j++) for (let i=0;i<3;i++){ x.fillStyle=`rgba(${one(['150,120,84','138,112,80','160,132,96'])},${between(.3,.5)})`; x.fillRect((i+(j%2?.04:0))*S/3+5,j*S/4+5,S/3-9,S/4-9); if (dice()<.4){ x.fillStyle='rgba(245,245,240,.55)'; x.fillRect((i+.3)*S/3,(j+.3)*S/4,S*.12,S*.08); } }
      for (let i=0;i<15;i++){ const y=between(-.05,1)*S, t=between(-14,14); x.strokeStyle=`rgba(255,255,255,${between(.14,.42)})`; x.lineWidth=between(2,9); x.beginPath(); x.moveTo(0,y); x.lineTo(S,y+t); x.stroke(); x.strokeStyle='rgba(74,84,88,.22)'; x.lineWidth=2; x.beginPath(); x.moveTo(0,y+7); x.lineTo(S,y+t+7); x.stroke(); }
      for (let i=0;i<26;i++){ x.strokeStyle=`rgba(255,255,255,${between(.1,.3)})`; x.lineWidth=1.5; x.beginPath(); const a=dice()*S,b=dice()*S; x.moveTo(a,b); x.lineTo(a+between(-50,50),b+between(20,90)); x.stroke(); }
      x.strokeStyle='rgba(50,58,60,.4)'; x.lineWidth=8; x.strokeRect(0,0,S,S);
    });
    const tubTex=paintTex(256,(x,S)=>{                        // a lidded tub: a rim, ribs and a label
      x.fillStyle='#d8dcde'; x.fillRect(0,0,S,S); speckle(x,S,60,'30,40,50');
      x.fillStyle='#f4f6f6'; x.fillRect(0,0,S,S*.14); x.fillStyle='rgba(10,16,24,.5)'; x.fillRect(0,S*.14,S,6); x.fillRect(0,S-8,S,8);
      for (let i=0;i<7;i++){ x.fillStyle='rgba(10,16,24,.22)'; x.fillRect((i+.5)*S/7-3,S*.2,5,S*.74); }
      x.fillStyle='#e9e6d8'; x.fillRect(S*.34,S*.42,S*.32,S*.26); x.fillStyle='#3a3a38'; for (let i=0;i<4;i++) x.fillRect(S*.37,S*(.46+i*.05),S*between(.12,.26),4);
    });
    const clad=std('metal',{map:cladTex,roughness:.62}), roofSheet=std('metal',{map:cladTex,color:sRGB(0x9a9d9c),roughness:.7}); roofSheet.shadowSide=THREE.FrontSide;   // shade from its top, or sun slips in along its underside
    const plaster=std('plaster',{map:plasterTex,roughness:.9}), cold=std('panel',{map:coldTex,roughness:.5});
    /* metres of wall to one copy of the picture, laid by where a thing is, so that it carries on past doors and corners */
    const TILE=new Map([[MAT.wall,3.6],[MAT.concrete,2.4],[clad,2],[roofSheet,2],[plaster,3.3],[cold,3.3]]);
    function worldUV(g,x,y,z,tile){
      const p=g.attributes.position, n=g.attributes.normal, uv=g.attributes.uv;
      for (let i=0;i<p.count;i++){
        const a=p.getX(i)+x, b=p.getY(i)+y, c=p.getZ(i)+z;
        if (Math.abs(n.getY(i))>.5) uv.setXY(i,a/tile,c/tile); else uv.setXY(i,(Math.abs(n.getX(i))>.5?c:a)/tile,b/tile);
      }
    }
    /** A box that stops everything, as kit.box, with its picture laid by where it is. */
    function solid(w,h,d,x,y,z,mat,opt){
      const m=kit.box(w,h,d,x,y,z,mat,opt);
      if (TILE.has(mat)) worldUV(m.geometry,x,y+h/2,z,TILE.get(mat));
      return m;
    }

    /* ---- small things, drawn together by material ---- */
    const tinted=(name,color,o)=>std(name,{color:sRGB(color),vertexColors:true,...o});
    const M={
      steel:tinted('steel',0x8b9298,{map:TEX.paint,roughness:.5,metalness:.16}), dark:tinted('steel',0x565d65,{map:TEX.paint,roughness:.6,metalness:.14}),
      blue:tinted('steel',0x2f5688,{map:TEX.paint,roughness:.55}), orange:tinted('steel',0xc8601c,{map:TEX.paint,roughness:.55}), yellow:tinted('steel',0xd0a024,{map:TEX.paint,roughness:.6}),
      green:tinted('steel',0x4c6a55,{map:TEX.paint,roughness:.6}), rust:tinted('rust',0x6b5040,{map:TEX.paint,roughness:.92}), red:tinted('steel',0xa03226,{map:TEX.paint,roughness:.55}),
      wood:tinted('wood',0x967c56,{map:TEX.wood,roughness:.95}), desk:tinted('wood',0xb39a74,{map:TEX.wood,roughness:.6}), card:tinted('crate',0xb08d62,{map:kit.cardTex(),roughness:.96}),
      wrap:tinted('crate',0xdfe5e6,{map:wrapTex,roughness:.34}), tub:tinted('plastic',0x4a7da8,{map:tubTex,roughness:.55}), white:tinted('plastic',0xd9dcd8,{roughness:.5}), black:tinted('rubber',0x25272a,{roughness:.85}), sack:tinted('sack',0xa9a293,{map:kit.clothTex(),roughness:.97}), cloth:tinted('cloth',0x59636d,{map:kit.clothTex(),roughness:.98})
    };
    kit.rustMats.push(M.rust);
    const BOX=new THREE.BoxGeometry(1,1,1), CYL=new THREE.CylinderGeometry(1,1,1,18), ROD=new THREE.CylinderGeometry(1,1,1,8);
    const heaps=new Map(), Q=new THREE.Quaternion(), E=new THREE.Euler();
    function put(geo,mat,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,tint=between(.86,1.1)){
      const g=geo.clone(); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),Q.setFromEuler(E.set(rx,ry,rz)),new THREE.Vector3(sx,sy,sz)));
      const n=g.attributes.position.count; g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(n*3).fill(tint),3));
      if (!heaps.has(mat)) heaps.set(mat,[]); heaps.get(mat).push(g);
    }
    const block=(mat,x,y,z,w,h,d,ry,tint)=>put(BOX,mat,x,y+h/2,z,w,h,d,0,ry||0,0,tint);     // y is the bottom
    /* What bullets and footing meet in place of the small things: plain boxes nobody sees. */
    const unseen={}; for (const k of ['crate','steel','wood','cloth','concrete','sand']){ unseen[k]=new THREE.MeshBasicMaterial({visible:false}); unseen[k].name=k; }
    unseen.iron=unseen.steel.clone(); unseen.iron.userData.matter='thick-metal';   // machines and posts, which stop far more: see multiplayer/materials.js
    function hit(kind,x,y,z,w,h,d,{ground=false,ceiling=false}={}){
      const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),unseen[kind]); m.position.set(x,y+h/2,z); scene.add(m); worldSolid.push(m);
      if (ground) groundMesh.push(m); if (ceiling) ceilMesh.push(m); return m;
    }
    /** hit, and nobody walks through it. */
    function stop(kind,x,y,z,w,h,d,{map=true,ground=true}={}){
      hit(kind,x,y,z,w,h,d,{ground}); addCollider(x,y,z,w,h,d);
      if (map && y<1 && h>.3) mapRects.push({x,z,w,d,c:h>1.3?'#4e555c':'#3f464d'});
    }

    /* ---- floor ---- */
    {
      const g=new THREE.PlaneGeometry(X1-X0+1,Z1-Z0+1); g.rotateX(-PI/2);
      const uv=g.attributes.uv,p=g.attributes.position; for (let i=0;i<p.count;i++) uv.setXY(i,p.getX(i)/76+.5,p.getZ(i)/76+.5);
      const slab=std('concrete',{map:TEX.concrete,color:sRGB(0xd8d6d0),roughness:.46}), S=2048, [c,x]=cvs(S);
      const U=v=>(v-X0)/(X1-X0)*S, V=v=>(v-Z0)/(Z1-Z0)*S, W=v=>v/(X1-X0)*S, H=v=>v/(Z1-Z0)*S;
      const yellow='rgba(206,160,40,.82)', white='rgba(214,214,206,.72)';
      const line=(x0,z0,x1,z1,t=.12,col=yellow)=>{ x.fillStyle=col; x.fillRect(U(Math.min(x0,x1)-t/2),V(Math.min(z0,z1)-t/2),W(Math.abs(x1-x0)+t),H(Math.abs(z1-z0)+t)); };
      const text=(t,wx,wz,size,turn=0,col=white)=>{ x.save(); x.translate(U(wx),V(wz)); x.scale(S/(X1-X0),S/(Z1-Z0)); x.rotate(turn); x.fillStyle=col; x.font=`bold ${size}px "Arial Narrow", Arial, sans-serif`; x.textAlign='center'; x.textBaseline='middle'; x.fillText(t,0,0); x.restore(); };
      const hatch=(x0,z0,x1,z1)=>{ x.save(); x.beginPath(); x.rect(U(x0),V(z0),W(x1-x0),H(z1-z0)); x.clip(); x.strokeStyle=yellow; x.lineWidth=W(.22); for (let i=x0-(z1-z0)-1;i<x1+1;i+=.6){ x.beginPath(); x.moveTo(U(i),V(z1)); x.lineTo(U(i+z1-z0),V(z0)); x.stroke(); } x.restore(); line(x0,z0,x1,z0,.1); line(x0,z1,x1,z1,.1); line(x0,z0,x0,z1,.1); line(x1,z0,x1,z1,.1); };
      for (const [i,a] of [-17,-7,7,17].entries()){ hatch(a-2,25.6,a+2,27.6); text('DOCK '+(i+1),a,24.6,1.1); }
      line(-21,13.6,21,13.6); line(-21,15.2,21,15.2);          // the walkway past the wall
      for (let a=-20;a<21;a+=5) if (Math.abs(a)>1) text('▸',a,14.4,1,0,'rgba(206,160,40,.55)');
      for (const a of [-17.1,-12.9,-8.7]) for (const s of [-1,1]){ line(a+s*.85,-10.3,a+s*.85,-1.3,.09); line(a+s*.85,1.3,a+s*.85,10.3,.09); }
      for (const [t,a] of [['A',-19.2],['B',-15],['C',-10.8]]){ text(t,a,10.9,1.3); text(t,a,-10.9,1.3); text(t,a,0,1.3); }
      line(-.3,-9.8,-.3,8.3); line(3.3,-9.8,3.3,8.3); line(-.3,-9.8,3.3,-9.8); line(-.3,8.3,3.3,8.3);
      hatch(.5,-1.2,2.5,1.2); hatch(2.6,-13.6,7,-12.3); hatch(-5.9,12.4,-1.1,13.5);
      text('SORTING',-3.6,0,1.2,-PI/2); text('PLANT ROOM — EAR PROTECTION',7,-14.6,.75,0,yellow); text('COLD STORE',-19.2,-13.4,.7); text('KEEP CLEAR',-3.5,16.4,1);
      x.globalCompositeOperation='destination-out';           // worn by years of wheels
      for (let i=0;i<620;i++){ const a=dice()*S,b=dice()*S,r=between(5,46),f=x.createRadialGradient(a,b,0,a,b,r); f.addColorStop(0,`rgba(0,0,0,${between(.2,.85)})`); f.addColorStop(1,'rgba(0,0,0,0)'); x.fillStyle=f; x.beginPath(); x.arc(a,b,r,0,7); x.fill(); }
      x.globalCompositeOperation='source-over';
      const track=(pts)=>{ for (const off of [-.5,.5]){ x.strokeStyle=`rgba(24,23,22,${between(.10,.22)})`; x.lineWidth=W(.17); x.beginPath(); pts.forEach(([a,b],i)=>i?x.lineTo(U(a+off),V(b+off)):x.moveTo(U(a+off),V(b+off))); x.stroke(); } };
      for (const q of [[[7,26],[6,19],[-3.5,13],[-3.5,-10]],[[-17,26],[-15,18],[-15,-10]],[[-7,26],[-4,18],[-3.4,11],[-10.8,10.9],[-10.8,-10.9]],[[17,26],[14,18],[3,15],[-3,12]],[[5,-9],[5,-15],[14,-20]],[[-19.2,10],[-19.2,-16],[-8,-20],[0,-19.5]]]) track(q);
      for (let i=0;i<60;i++){ const a=dice()*S,b=dice()*S,r=between(8,60),f=x.createRadialGradient(a,b,0,a,b,r); f.addColorStop(0,`rgba(28,25,22,${between(.08,.3)})`); f.addColorStop(1,'rgba(28,25,22,0)'); x.fillStyle=f; x.beginPath(); x.arc(a,b,r,0,7); x.fill(); }
      const marks={value:finishTex(c,null,true)}; marks.value.flipY=false;
      slab.onBeforeCompile=sh=>{
        sh.uniforms.tMarks=marks;
        sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D tMarks;')
          .replace('#include <map_fragment>',`#include <map_fragment>
            vec4 marks = texture2D(tMarks, (vUv/9.0-0.5)*76.0/vec2(${(X1-X0).toFixed(1)},${(Z1-Z0).toFixed(1)})+0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, marks.rgb*marks.rgb, marks.a);`)
          .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
            roughnessFactor += 0.5*(0.35-dot(diffuseColor.rgb, vec3(0.333)));`);
      };
      const floor=new THREE.Mesh(g,slab); floor.receiveShadow=true; scene.add(floor); worldSolid.push(floor); groundMesh.push(floor);
    }

    /* ---- walls with openings ---- */
    /** Along x at z=`at`, or along z at x=`at`. gaps: [from, to, bottom, top]. */
    function wall(axis,at,from,to,y0,y1,thick,mat,gaps=[],opt={}){
      const cuts=[...new Set([from,to,...gaps.flatMap(g=>[g[0],g[1]])])].filter(v=>v>=from&&v<=to).sort((a,b)=>a-b);
      let run=null;
      const lay=(a,b,lo,hi)=>{ if (b-a<.01||hi-lo<.01) return; const mid=(a+b)/2, o={map:lo<.1&&hi>1.5?'#59626a':undefined,...opt};
        axis==='x'?solid(b-a,hi-lo,thick,mid,lo,at,mat,o):solid(thick,hi-lo,b-a,at,lo,mid,mat,o); };
      for (let i=0;i<cuts.length-1;i++){
        const a=cuts[i], b=cuts[i+1], holes=gaps.filter(g=>g[0]<b-.001&&g[1]>a+.001&&g[3]>y0&&g[2]<y1).sort((p,q)=>p[2]-q[2]);
        if (!holes.length){ run=run?[run[0],b]:[a,b]; continue; }
        if (run){ lay(...run,y0,y1); run=null; }
        let y=y0; for (const g of holes){ lay(a,b,y,Math.max(y,g[2])); y=Math.max(y,Math.min(y1,g[3])); } lay(a,b,y,y1);
      }
      if (run) lay(...run,y0,y1);
    }
    /** The frame round an opening: green, as on every map, where one can go. */
    function frame(axis,at,hole,thick){
      const sill=hole[2]>.3&&hole[2]!==DECK; wayThrough(axis,at,hole,thick,{sill});
      for (let i=sill?4:3;i;i--) dice();                      // rolls the old steel frames took: without them all the stock would change
    }
    /* outer walls: brick to 2.4 m, steel sheets above, with a row of glass high up on the two sunny sides */
    const WEST=[[-9.5,-.6],[.6,9.5]], SOUTH=[[-19,-15],[-9,-5],[5,9],[15,19]];
    const glassW=WEST.map(([a,b])=>[a,b,4.9,6.3]), glassS=SOUTH.map(([a,b])=>[a,b,4.7,6.1]);
    for (const [mat,lo,hi] of [[MAT.wall,0,2.4],[clad,2.4,ROOF]]){
      wall('z',X0-.25,Z0-.5,Z1+.5,lo,hi,.5,mat,glassW); wall('z',X1+.25,Z0-.5,Z1+.5,lo,hi,.5,mat);
      wall('x',Z0-.25,X0,X1,lo,hi,.5,mat); wall('x',Z1+.25,X0,X1,lo,hi,.5,mat,glassS);
    }
    for (const [a,b] of WEST) for (const z of [a,(2*a+b)/3,(a+2*b)/3,b]) block(M.dark,X0-.25,4.9,z,.12,1.4,.09);
    for (const [a,b] of SOUTH) for (const x of [a,(a+b)/2,b]) block(M.dark,x,4.7,Z1+.25,.09,1.4,.12);
    /* the sheets' edge on top of the brick */
    for (const [x,z,w,d] of [[X0+.03,0,.1,56],[X1-.03,0,.1,56],[0,Z0+.03,44,.1],[0,Z1-.03,44,.1]]) block(M.dark,x,2.36,z,w,.1,d,0,1);

    for (const [a,b] of WEST) kit.breaks.panes.push({along:'z',at:X0-.25,hole:[a,b,4.9,6.3],cols:3});
    for (const [a,b] of SOUTH) kit.breaks.panes.push({along:'x',at:Z1+.25,hole:[a,b,4.7,6.1],cols:2});

    /* roof, with its glass */
    {
      const zs=[...new Set([Z0-.5,Z1+.5,...SKYLIGHTS.flatMap(s=>[s[2],s[3]])])].sort((a,b)=>a-b);
      for (let i=0;i<zs.length-1;i++){
        const mid=(zs[i]+zs[i+1])/2, d=zs[i+1]-zs[i]; let x=X0-.5;
        for (const s of SKYLIGHTS.filter(s=>s[2]<mid&&s[3]>mid).sort((a,b)=>a[0]-b[0]).concat([[X1+.5]])){
          if (s[0]-x>.01) solid(s[0]-x,.3,d,(x+s[0])/2,ROOF,mid,roofSheet,{collide:false,ground:false,ceiling:true});
          x=s[1];
        }
      }
      for (const [a,b,c,d] of SKYLIGHTS){
        kit.breaks.panes.push({along:'y',at:ROOF+.15,hole:[a,b,c,d],cols:2});
        for (let z=c;z<=d+.01;z+=(d-c)/Math.round((d-c)/1.6)) block(M.dark,(a+b)/2,ROOF+.02,z,b-a,.12,.07);
        for (const x of [a,(a+b)/2,b]) block(M.dark,x,ROOF+.02,(c+d)/2,.07,.14,d-c);
      }
    }
    /* roof trusses every 4 m, and the rails along the building that they carry */
    for (let z=-26;z<=26;z+=4){
      const from=z<-12?-4:X0, n=Math.round((X1-from)/2);
      for (const [y,t] of [[6.88,.14],[6.3,.11]]) block(M.steel,(from+X1)/2,y-t/2,z,X1-from,t,.14,0,.9);
      for (let i=0;i<n;i++){ const a=from+i*(X1-from)/n, w=(X1-from)/n, ang=Math.atan2(.56,w)*(i%2?-1:1); put(BOX,M.steel,a+w/2,6.58,z,Math.hypot(.56,w),.07,.07,0,0,ang,.85); }
    }
    for (const x of [-20,-16,-9.5,-2,4,8,14,20]) block(M.steel,x,6.93,x<-4?8:0,.1,.08,x<-4?40:56,0,.8);

    /* dock | middle | north */
    const S1=[[-16.2,-13.8,0,2.5],[-6,-1,0,4.1],[14,16.5,0,2.5]], S2=[[-20.4,-18,0,2.5],[2.5,7,0,3.8],[14,16.5,0,2.5],[19.8,22,DECK,6]];
    wall('x',12,X0,X1,0,2.4,.5,MAT.wall,S1); wall('x',12,X0,X1,2.4,ROOF,.5,clad,S1);
    wall('x',-12,X0,X1,0,DECK,.5,MAT.wall,S2); wall('x',-12,X0,X1,DECK,ROOF,.5,clad,S2);
    for (const g of S1) frame('x',12,g,.5); for (const g of S2) frame('x',-12,g,.5);
    /* cold store: its own lining and low ceiling */
    const door=[-21,-18,0,2.9];
    wall('z',-4,Z0,-12.25,0,ROOF,.5,clad,[door]); frame('z',-4,door,.5);
    wall('z',-4.3,Z0,-12.25,0,4.2,.1,cold,[door]); wall('z',X0+.05,Z0,-12.25,0,4.2,.1,cold); wall('x',Z0+.05,X0,-4.25,0,4.2,.1,cold); wall('x',-12.3,X0,-4.25,0,4.2,.1,cold,[S2[0]]);
    solid(18,.3,15.9,-13,4.2,-20.05,cold,{collide:false,ground:false,ceiling:true});

    /* ---- offices, and the gallery on top ---- */
    const hall=[[-9.5,-6.5,1.05,2.35],[-1.8,.9,0,2.5],[6.7,8.8,1.05,2.35]], low=3.3;
    /* a door beside each window, so that whoever watches the middle one can be gone round */
    const more=[[-5.9,-4.4,0,2.4],[4.6,6.1,0,2.4]];
    wall('z',9.1,-11.75,11.75,0,low,.3,plaster,[...hall,...more]); for (const g of hall) frame('z',9.1,g,.3); for (const g of more) wayThrough('z',9.1,g,.3);
    const south=[10.2,12.3,0,2.4], north=[17.5,19.6,0,2.4];
    wall('x',2.1,9.25,X1,0,low,.3,plaster,[south]); frame('x',2.1,south,.3);
    wall('x',-3.1,9.25,X1,0,low,.3,plaster,[north]); frame('x',-3.1,north,.3);
    /* lining, so that the rooms don't show the outside's brick and steel */
    wall('z',X1-.04,-11.75,11.75,0,low,.08,plaster); wall('x',11.71,9.25,X1,0,low,.08,plaster,[S1[2]]); wall('x',-11.71,9.25,X1,0,low,.08,plaster,[S2[2]]);
    solid(X1-8.95,.3,23.5,(X1+8.95)/2,low,0,MAT.concrete,{collide:false,ground:true,ceiling:true});
    block(M.yellow,8.95,low+.02,0,.06,.26,23.5,0,1);
    /* rail: nobody steps off by accident, but you can climb over and drop */
    addCollider(9.1,DECK,-.9,.16,1.06,21.7);
    for (const y of [.35,.7,1.03]) put(ROD,M.yellow,9.1,DECK+y,-.9,.028,21.7,.028,PI/2,0,0,1);
    for (let z=-11.6;z<=9.95;z+=1.8) put(ROD,M.yellow,9.1,DECK+.52,Math.min(z,9.9),.03,1.04,.03,0,0,0,1);
    for (const [a,b] of [[-10.6,-7.4],[-3.4,-.6],[5,8.6]]){ block(M.steel,9.1,DECK+.05,(a+b)/2,.05,.95,b-a); hit('steel',9.1,DECK+.02,(a+b)/2,.08,1.02,b-a,{ground:true}); }
    /* control room */
    const look=[-2.6,2.6,DECK+1,DECK+2.15], top=6.5, cs=[15,16.9,DECK,DECK+2.35], cn=[18.6,20.5,DECK,DECK+2.35];
    wall('z',13.4,-3.5,3.5,DECK,top,.3,plaster,[look]); wall('x',3.35,13.55,X1,DECK,top,.3,plaster,[cs]); wall('x',-3.35,13.55,X1,DECK,top,.3,plaster,[cn]);
    frame('z',13.4,look,.3); frame('x',3.35,[15,16.9,DECK,DECK+2.35],.3); frame('x',-3.35,cn,.3);
    solid(8.75,.15,7,17.625,top,0,MAT.concrete,{collide:false,ground:false,ceiling:true});

    /* ---- stairs ---- */
    /** From (x, z) on the floor up to the deck. dir: 'x' climbs towards +x, 'z' towards +z. */
    function stairs(dir,x,z,len,width,railOn){
      const n=20, wedge=new THREE.BufferGeometry(), w=width/2, at=(l,y,s)=>dir==='x'?[x+l,y,z+s]:[x+s,y,z+l];
      const flip=dir==='z', [a,b,c,d,e,f]=[at(0,0,-w),at(0,0,w),at(len,0,-w),at(len,0,w),at(len,DECK,-w),at(len,DECK,w)];
      const tris=[[a,b,f],[a,f,e],[a,e,c],[b,d,f],[c,e,f],[c,f,d]].flatMap(t=>flip?[t[0],t[2],t[1]]:t).flat();
      wedge.setAttribute('position',new THREE.Float32BufferAttribute(tris,3)); wedge.computeVertexNormals(); wedge.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(36),2));
      const ramp=new THREE.Mesh(wedge,unseen.steel); scene.add(ramp); worldSolid.push(ramp); groundMesh.push(ramp);
      for (let i=0;i<n;i++){
        const l=(i+.5)*len/n, [px,,pz]=at(l,0,0), h=(i+1)*DECK/n, s=len/n;
        dir==='x'?block(M.dark,px,0,pz,s,h-.03,width-.04,0,.9):block(M.dark,px,0,pz,width-.04,h-.03,s,0,.9);
        dir==='x'?block(M.steel,px-.01,h-.035,pz,s+.03,.035,width,0,1):block(M.steel,px,h-.035,pz-.01,width,.035,s+.03,0,1);
      }
      for (let i=2;i<10;i++){                                 // solid under the steps, or a round could begin inside them
        const l=(i+.5)*len/10, [cx,,cz]=at(l,0,0), h=i*DECK/10-.2;     // low enough to step over from below
        dir==='x'?addCollider(cx,0,cz,len/10,h,width):addCollider(cx,0,cz,width,h,len/10);
      }
      const ang=Math.atan2(DECK,len), long=Math.hypot(DECK,len);
      for (const s of railOn){
        const side=s*(w+.06), [cx,,cz]=at(len/2,0,side);
        dir==='x'?addCollider(cx,0,z+s*(w+.08),len,DECK+1,.12):addCollider(x+s*(w+.08),0,cz,.12,DECK+1,len);
        for (const up of [.55,1.02]) dir==='x'?put(ROD,M.yellow,cx,DECK/2+up,cz,.028,long,.028,0,0,ang-PI/2,1):put(ROD,M.yellow,cx,DECK/2+up,cz,.028,long,.028,PI/2-ang,0,0,1);
        for (let i=0;i<=6;i++){ const [px,,pz]=at(.1+i*(len-.2)/6,0,side); put(ROD,M.yellow,px,(.1+i*(len-.2)/6)/len*DECK+.5,pz,.03,1.04,.03,0,0,0,1); }
      }
      dir==='x'?mapRects.push({x:x+len/2,z,w:len,d:width,c:'#5d666e'}):mapRects.push({x,z:z+len/2,w:width,d:len,c:'#5d666e'});
    }
    stairs('x',.8,10.9,8.15,1.65,[-1]);
    stairs('z',20.9,-21.5,9.25,2.2,[-1]);                       // right up to the wall: a gap would swallow people

    /* ---- goods ---- */
    /** A pallet, its boards along x. */
    function pallet(x,y,z){
      for (const s of [-.5,0,.5]) block(M.wood,x,y,z+s,1.2,.09,.1,0,between(.6,.8));
      for (let i=0;i<5;i++) block(M.wood,x-.5+i*.25,y+.09,z,.17,.03,1.1);
    }
    /** Goods on a pallet, up to `h` high. Returns how high they are. */
    function goods(x,y,z,h,kind=one(['card','card','card','tub','wrap'])){
      pallet(x,y,z); y+=.12;
      if (kind==='wrap'){ h-=.12; block(M.wrap,x,y,z,1.08,h,1,0,between(.8,1.05)); return h+.12; }
      const s=kind==='tub'?[.54,.3,.49]:one([[.54,.36,.49],[.36,.42,.49],[.54,.5,.98]]), nx=Math.round(1.08/s[0]), nz=Math.round(.98/s[2]), ny=Math.max(1,Math.floor((h-.12)/s[1])), mat=kind==='tub'?M.tub:M.card;
      for (let j=0;j<ny;j++) for (let i=0;i<nx;i++) for (let k=0;k<nz;k++){
        if (j===ny-1 && ny>1 && dice()<.22) continue;
        block(mat,x-.54+(i+.5)*s[0],y+j*s[1],z-.49+(k+.5)*s[2],s[0]-.02,s[1]-.015,s[2]-.02,between(-.03,.03));
      }
      return .12+ny*s[1];
    }
    const stack=(x,z,h,kind)=>{ const top=goods(x,0,z,h,kind); stop('crate',x,0,z,1.2,top,1.1); };

    /* racks: three bays of 2.8 m, 1.1 m deep, shelves at 2.2, 3.9 and 5.4 m. `open` is a bay to walk through. */
    const LEVELS=[2.2,3.9,5.4], BAY=2.8;
    function rack(x,z0,open=[]){
      for (let i=0;i<=3;i++) for (const s of [-.5,.5]){ block(M.blue,x+s,0,z0+i*BAY,.09,5.6,.09,0,1); block(M.yellow,x+s*1.16,0,z0+i*BAY,.07,.42,.16,0,1); }
      for (let i=0;i<=3;i++) for (let y=.3;y<5.3;y+=1.1) put(BOX,M.blue,x,y+.5,z0+i*BAY,1.42,.04,.04,0,0,(y/1.1|0)%2?.8:-.8,.85);
      for (const y of LEVELS){
        for (const s of [-.5,.5]) block(M.orange,x+s,y-.13,z0+1.5*BAY,.06,.13,3*BAY,0,1);
        hit('steel',x,y-.1,z0+1.5*BAY,1.06,.1,3*BAY,{ceiling:true});
        block(M.steel,x,y-.03,z0+1.5*BAY,1,.03,3*BAY,0,.8);
      }
      for (let i=0;i<3;i++){
        const mid=z0+(i+.5)*BAY, through=open.includes(i);
        addCollider(x,through?2.05:0,mid,1.12,(through?ROOF-2.05:ROOF),BAY-(through?.1:0));
        if (through) for (const s of [-.5,.5]) wayThrough('z',x+s,[mid-BAY/2+.06,mid+BAY/2-.06,0,2.07],.05);
        if (!through) mapRects.push({x,z:mid,w:1.1,d:BAY,c:'#5a6068'});
        for (const [k,y] of [0,...LEVELS].entries()) for (const s of [-.66,.66]){
          if (!k && through || k && dice()<.2) continue;
          const h=k===3?between(.4,.8):!k?between(.7,1.7):between(.6,1.35), kind=undefined, tall=goods(x,y,mid+s,h,kind);
          hit('crate',x,y,mid+s,1.1,tall,1.1);
        }
      }
      for (const z of open.flatMap(i=>[z0+i*BAY,z0+(i+1)*BAY])){ addCollider(x-.5,0,z,.12,2.1,.12); addCollider(x+.5,0,z,.12,2.1,.12); }
    }
    rack(-17.1,-10,[1]); rack(-17.1,1.6); rack(-12.9,-10); rack(-12.9,1.6,[1]); rack(-8.7,-10,[0]); rack(-8.7,1.6,[2]);
    for (const [z,h] of [[-10.6,1.2],[-9.2,.8],[-6.4,1.4],[-3.1,.6],[.2,1.3],[3.4,.9],[4.8,1.5],[8.6,1.1]]) stack(-21.3,z,h);   // along the wall

    /* dock */
    for (const [x,z,h,kind] of [[-3.3,18.3,1.5,'card'],[-2,18.5,1,'tub'],[-3.5,19.6,.8,'wrap'],[5.6,15.1+1.9,1.35,'wrap'],[6.9,17.2,1.35,'card'],[5.9,21.2,.9,'tub'],[-20.9,26.8,1.4,'wrap'],[-20.9,25.5,1,'card'],[-12,26.9,1.2,'card'],[2.2,26.9,1.1,'wrap'],[11.9,26.9,1.4,'card'],[20.9,16.4,1.3,'tub'],[20.9,17.7,1.5,'card'],[-20.9,14.2+3.1,1.2,'card']]) stack(x,z,h,kind);
    for (const x of [-17,-7,7,17]){                           // shut doors
      for (let i=0;i<19;i++) block(M.steel,x,.06+i*.19,Z1-.06,3.6,.165,.09,0,.92);
      block(M.dark,x-1.9,0,Z1-.08,.2,3.8,.2,0,1); block(M.dark,x+1.9,0,Z1-.08,.2,3.8,.2,0,1); block(M.dark,x,3.66,Z1-.14,4.2,.5,.34,0,1); noWay('x',Z1-.13,[x-1.8,x+1.8,0,3.6],.05,[1.1]);
      for (const s of [-2.35,2.35]){ put(CYL,M.yellow,x+s,.5,27.1,.11,1,.11,0,0,0,1); put(CYL,M.black,x+s,.62,27.1,.113,.16,.113); addCollider(x+s,0,27.1,.24,1,.24); hit('iron',x+s,0,27.1,.2,1,.2); }
    }
    {                                                         // forklift: these boxes stand in for the model
      const g=mergeGeoms([[1,.7,1.7,.62,0],[1,.07,1.25,2.2,0],[.8,2.5,.14,1.3,1.02]].map(([w,h,d,y,z])=>{ const b=new THREE.BoxGeometry(w,h,d); b.translate(0,y,z); return b; }));
      g.rotateY(2.5); g.translate(11,0,15.9);
      const m=new THREE.Mesh(g,MAT.metal); m.castShadow=m.receiveShadow=true; m.userData.standIn='forklift'; m.userData.matter='thick-metal'; scene.add(m); worldSolid.push(m);
      addTurned(11,15.9,2.5,-.65,.65,-.92,1.1,2.4); mapRects.push({x:11,z:15.9,w:1.9,d:2.3,c:'#5a6068'});
    }

    /* crates and drums, as in the yard */
    const crates=(list)=>kit.instancedByColor(new THREE.BoxGeometry(1.25,1.25,1.25),MAT.crate,list.map(([x,y,z,r],i)=>{
      addCollider(x,y,z,1.34,1.25,1.34); if (!y) mapRects.push({x,z,w:1.25,d:1.25,c:'#4a4238'});
      return {x,y:y+.625,z,rotY:r,color:[0xd8c39c,0xc2a679,0xa98d64][i%3]}; }));
    crates([[-10.6,0,23.6,.04],[-9.2,0,23.7,-.05],[-9.9,1.25,23.6,.1],[16.6,0,20.2,.05],[17.95,0,20.3,-.06],
      [5.9,0,-5.2,.05],[5.9,0,-6.55,-.04],[5.9,1.25,-5.9,.12],[-5.2,0,4.2,.06],[-5.2,0,-7.2,-.05],[6.3,0,5.2,.08],
      [18.9,DECK,-9.4,.06],[17.5,DECK,-9.3,-.05],[18.2,DECK,9.9,.04],[10.2,0,-15.1,.07],[10.2,0,-16.5,-.03]]);
    const drums=(list)=>kit.instancedByColor(new THREE.CylinderGeometry(.36,.36,.95,24,1),MAT.barrel,list.map(([x,y,z],i)=>{
      addCollider(x,y,z,.74,.95,.74); if (!y) mapRects.push({x,z,w:.72,d:.72,c:'#4a4a48'});
      return {x,y:y+.475,z,rotY:i*1.7,color:[0xb8402c,0x6f7d64,0x7d8288,0x8a6a3c][i===10?0:i%4]}; }));
    drums([[1.2,0,-27.3],[2,0,-27.2],[1.6,0,-26.5],[1.5,.95,-27],[17.6,0,-27.3],[18.4,0,-27.2],[18,0,-26.5],[-20.9,0,14.6],[-20.2,0,14.3],[8,0,-13.1],[8.7,0,-13.3]]);

    /* ---- sorting floor ---- */
    for (const [a,b] of [[-9,-1.2],[1.2,7.5]]){
      const mid=(a+b)/2, len=b-a;
      block(M.black,1.5,.84,mid,.92,.06,len,0,1); for (const s of [-.53,.53]) block(M.green,1.5+s,.7,mid,.1,.24,len,0,1);
      for (let z=a+.3;z<b;z+=(len-.6)/4) for (const s of [-.48,.48]) block(M.dark,1.5+s,0,z,.1,.74,.1,0,1);
      block(M.steel,1.5,.24,mid,.7,.3,len-.8,0,.8);          // motors and trays beneath: no crawling under
      stop('iron',1.5,0,mid,1.16,.9,len);
    }
    for (const [z,w,h,d,m] of [[-8.2,.5,.34,.42,'card'],[-3.2,.44,.3,.6,'card'],[-2.1,.6,.42,.44,'card'],[2.2,.4,.26,.5,'tub'],[3.6,.56,.4,.5,'card'],[4.5,.36,.5,.36,'card'],[6.4,.6,.36,.44,'card']]) block(M[m],1.5+between(-.1,.1),.9,z,w,h,d,between(-.3,.3));
    block(M.green,.62,0,-5.4,.22,2.1,2.2,0,1); block(M.green,2.38,0,-5.4,.22,2.1,2.2,0,1); block(M.green,1.5,1.55,-5.4,1.98,.75,2.2,0,1); block(M.yellow,1.5,1.5,-4.28,1.98,.09,.05,0,1);
    stop('iron',.62,0,-5.4,.22,2.3,2.2,{map:false}); stop('iron',2.38,0,-5.4,.22,2.3,2.2,{map:false}); hit('iron',1.5,1.55,-5.4,1.98,.75,2.2,{ground:true}); addCollider(1.5,1.55,-5.4,1.98,.75,2.2);
    stack(5.7,1.2,1.3,'wrap'); stack(-4.9,-3.2,1.1,'tub'); stack(-4.9,9.2,1.4,'card'); stack(7.6,-10.9,1.3,'card');
    for (const z of [-9.4,-1.6,5.8]){ solid(.36,ROOF,.36,-6.6,0,z,MAT.concrete,{map:'#59626a'}); block(M.yellow,-6.6,0,z,.42,1.1,.42,0,1); }
    /* air duct down the hall */
    block(M.steel,-6.4,5.35,0,.9,.6,23,0,1.05); for (let z=-10;z<=10;z+=2.5) block(M.dark,-6.4,5.32,z,.96,.66,.07,0,1);
    for (const z of [-7.5,-2.5,2.5,7.5]) block(M.dark,-5.93,5.47,z,.05,.34,.8,0,1);

    /* ---- offices ---- */
    /** A desk with a screen; `turn` counts quarter turns, and at 0 you would sit on its +z side. */
    function desk(x,z,y=0,turn=0,w=1.6){
      const r=turn*PI/2, c=Math.cos(r), s=Math.sin(r), at=(a,b)=>[x+a*c+b*s,z-a*s+b*c], b=(mat,a,yy,d,ww,h,dd,tint)=>{ const [px,pz]=at(a,d); block(mat,px,y+yy,pz,ww,h,dd,r,tint); };
      b(M.desk,0,.7,0,w,.05,.8); b(M.dark,-w/2+.05,0,0,.06,.7,.74); b(M.dark,w/2-.25,0,0,.44,.7,.7); b(M.dark,0,.2,-.34,w,.5,.03);
      b(M.black,-.15,.95,-.18,.56,.34,.04); b(M.black,-.15,.75,-.18,.08,.24,.05); b(M.black,-.15,.755,.12,.42,.02,.15); b(M.white,.42,.75,.05,.22,.02,.3);
      b(M.cloth,between(-.2,.2),.42,.72,.46,.08,.46); b(M.cloth,0,.55,.95,.44,.5,.07); b(M.black,0,.02,.72,.06,.42,.06);
      { const [cx,cz]=at(0,.76); addCollider(cx,y,cz,.5,1.05,.5); } // the chair
      turn%2?stop('wood',x,y,z,.82,.76,w,{map:!y}):stop('wood',x,y,z,w,.76,.82,{map:!y});
    }
    function cabinet(x,z,y=0,turn=0,h=1.35,n=3,mat=M.steel){
      const long=turn%2===0, w=n*.48;
      for (let i=0;i<n;i++){ const o=-w/2+(i+.5)*.48, [px,pz]=long?[x+o,z]:[x,z+o]; block(mat,px,y,pz,long?.46:.6,h,long?.6:.46);
        for (let k=.1;k<h-.2;k+=.33) for (const s of [-.305,.305]) long?block(M.dark,px,y+k+.12,z+s,.14,.02,.02):block(M.dark,x+s,y+k+.12,pz,.02,.02,.14); }
      stop('steel',x,y,z,long?w:.62,h,long?.62:w);
    }
    desk(11.6,8.9); desk(13.5,8.9); desk(18.2,9.4,0,2); desk(20,9.4,0,2); desk(18.2,8.5); desk(20,8.5);
    cabinet(21.5,5,0,1,1.35,4); cabinet(16.4,2.6,0,0,1.35,4); cabinet(14.2,5.9,0,0,1.1,5); cabinet(9.7,3.3,0,1,1.35,2);
    /* passage: lockers and a crate to hide behind */
    cabinet(20.9,1.6,0,0,1.9,4,M.blue); cabinet(13.6,-2.6,0,0,1.9,5,M.blue); stack(21.3,-1.9,1.3,'card'); cabinet(15.3,1.55,0,0,1,2);
    /* canteen */
    for (const [x,z] of [[12.3,-6.1],[12.3,-9],[17.2,-6.1],[17.2,-9]]){
      block(M.white,x,.72,z,1.9,.05,.85); for (const s of [-.7,.7]) block(M.dark,x+s,0,z,.07,.72,.5); stop('wood',x,0,z,1.9,.78,.85);
      for (const s of [-.7,.7]){ block(M.orange,x,.42,z+s,1.7,.05,.3); for (const k of [-.7,.7]) block(M.dark,x+k,0,z+s,.05,.42,.22); addCollider(x,0,z+s,1.7,.47,.3); hit('wood',x,.4,z+s,1.7,.07,.3,{ground:true}); }
      if (x<15) block(M.card,x+.3,.77,z,.3,.2,.22,.4);
    }
    block(M.desk,21.4,0,-7,.9,.95,5,0,.85); block(M.steel,21.4,.95,-7,1,.05,5.1,0,1); stop('wood',21.4,0,-7,1,1,5.1);
    for (const [z,m] of [[-10.3,M.red],[-11.15,M.blue]]){ block(m,21.5,0,z,.8,1.95,.82,0,1); block(M.black,21.08,.75,z-.08,.03,.95,.5,0,1); stop('steel',21.5,0,z,.8,1.95,.82); }
    for (const z of [-5.2,-6.1,-8.4]) block(M.white,21.5,1,z,.34,.42,.34,.1);
    /* gallery: files and boxes south, spares north, consoles in the control room */
    cabinet(13.2,6.2,DECK,0,1.35,5); cabinet(19.4,6.4,DECK,0,1.35,4); cabinet(21.5,9.6,DECK,1,1.9,4,M.green); desk(13.6,9.7,DECK);
    for (const [x,z,h] of [[16.4,10.6,1.1],[11.4,6.9,.8]]){ const t=goods(x,DECK,z,h,'card'); stop('crate',x,DECK,z,1.2,t,1.1); }
    for (const [x,z] of [[13.2,-6.2],[13.2,-9.2]]){           // shelves of spares
      for (const y of [.1,.7,1.3,1.9]) block(M.steel,x,DECK+y,z,2.8,.04,.6,0,.9); for (const a of [-1.38,1.38]) for (const s of [-.27,.27]) block(M.blue,x+a,DECK,z+s,.05,2,.05,0,1);
      for (const y of [.14,.74,1.34]) for (let a=-1.1;a<1.2;a+=.55) if (dice()<.8) block(one([M.card,M.tub,M.rust,M.red]),x+a,DECK+y,z,between(.3,.46),between(.2,.42),.42);
      stop('steel',x,DECK,z,2.8,1.95,.6);
    }
    block(M.dark,14.15,DECK,0,.8,.75,5,0,1); block(M.steel,14.15,DECK+.75,0,.9,.06,5,0,1); stop('steel',14.15,DECK,0,.9,.82,5);
    const screens=[]; for (let z=-2;z<=2;z+=1){ put(BOX,M.black,14.0,DECK+1.02,z,.05,.4,.72,0,0,.18,1); screens.push([14.04,DECK+1.02,z]); }
    cabinet(21.5,0,DECK,1,1.9,5,M.dark); desk(18.4,-.6,DECK,0); desk(18.4,-1.5,DECK,2);

    /* ---- cold store ---- */
    for (const [x,z] of [[-16.6,-17.6],[-16.6,-23.4],[-10,-16.6],[-10,-23.6]]){
      for (const y of [.12,.85,1.6]) block(M.steel,x,y,z,1,.05,3.8,0,1.15); for (const a of [-.48,.48]) for (const s of [-1.86,0,1.86]) block(M.steel,x+a,0,z+s,.06,2.25,.06,0,1.1);
      for (const y of [.17,.9,1.65]) for (let s=-1.45;s<1.6;s+=.72) if (y<1 || dice()<.72){ block(dice()<.6?M.tub:M.white,x,y,z+s,.86,between(.3,.52),.64); }
      stop('crate',x,0,z,1.02,.62,3.8); hit('crate',x,.85,z,1.02,.55,3.8); hit('crate',x,1.6,z,1.02,.45,3.8); addCollider(x,.6,z,1.02,1.55,3.8);
    }
    for (const [x,z,h,k] of [[-21.3,-27.35,1.5,'wrap'],[-19.7,-27,1.2,'tub'],[-5.1,-13.3,1.3,'wrap'],[-5.1,-27,1.4,'tub'],[-13.3,-20.3,1.2,'wrap'],[-13.3,-27,1.3,'wrap'],[-21,-20.6,1.4,'tub'],[-13.5,-13.2,1,'wrap']]) stack(x,z,h,k);
    for (const x of [-16,-9]){                                // chillers under the ceiling
      block(M.white,x,3.45,-27.4,2.6,.7,.8,0,1); for (const s of [-.65,.65]) put(CYL,M.dark,x+s,3.8,-26.98,.28,.05,.28,PI/2,0,0,1); put(ROD,M.steel,x+1.5,3.8,-27.6,.05,1,.05,0,0,PI/2); }
    /* strips of plastic in the doorway, high enough to walk under */
    for (let z=-20.9;z<-18;z+=.24) block(M.wrap,-4,2.3,z,.02,.6,.2,between(-.1,.1),1);

    /* ---- plant room ---- */
    function generator(x,z){
      block(M.dark,x,0,z,4.2,.18,1.9,0,1); block(M.green,x,.18,z,4,1.75,1.7,0,1); block(M.dark,x,1.93,z,3.8,.1,1.5,0,1);
      for (const s of [-.86,.86]){ for (const a of [-1.35,-.45,.45]) block(M.green,x+a,.4,z+s,.82,1.3,.03,0,.82); for (let y=.5;y<1.65;y+=.13) block(M.dark,x+1.42,y,z+s,.9,.06,.05,0,1); }
      block(M.yellow,x-2.02,.9,z,.05,.5,.7,0,1); put(CYL,M.rust,x+1.2,4.4,z,.14,5.1,.14); put(CYL,M.steel,x+1.2,2.5,z,.26,1,.26);
      stop('iron',x,0,z,4.2,2,1.9);
    }
    generator(4.2,-18.4); generator(4.2,-23.2); generator(13.4,-20.6);
    for (const [x,z] of [[-2.4,-26.2],[-2.4,-23.6],[8.6,-26.6],[11.2,-26.6]]){
      put(CYL,M.white,x,1.95,z,.98,3.3,.98,0,0,0,.8); put(CYL,M.steel,x,3.64,z,.8,.14,.8); put(CYL,M.steel,x,.15,z,1.02,.3,1.02); for (const y of [1.1,2.7]) put(CYL,M.blue,x,y,z,.995,.1,.995,0,0,0,1);
      put(ROD,M.rust,x+.4,5.1,z,.09,3,.09); stop('iron',x,0,z,1.75,3.7,1.75);
    }
    for (const [y,r,m] of [[4.6,.16,M.rust],[5.05,.11,M.steel],[5.4,.13,M.green]]){ put(CYL,m,9,y,-27.65,r,25.5,r,0,0,PI/2,1); for (let x=-2;x<22;x+=4) block(M.dark,x,y-r-.06,-27.8,.08,r*2+.12,.4,0,1); }
    for (const [x,m] of [[14.2,M.rust],[6,M.green]]){ put(CYL,m,x,3.9,-27.6,.11,2.6,.11); put(CYL,M.red,x,2.9,-27.35,.24,.05,.24,PI/2); }
    for (let i=0;i<5;i++){ block(M.steel,10.6+i*.82,0,-12.72,.8,2.05,.5,0,.95); block(M.dark,10.6+i*.82,1.35,-12.99,.4,.3,.03,0,1); } stop('steel',12.24,0,-12.72,4.1,2.05,.55);
    { const x=-3.4,z=-14.6; for (let i=0;i<5;i++){ put(CYL,i%2?M.green:M.rust,x,.75,z+i*.34-.68,.145,1.4,.145); put(ROD,M.dark,x,1.52,z+i*.34-.68,.06,.16,.06); } block(M.steel,x,1.2,z,.1,.07,1.9); stop('iron',x,0,z,.5,1.5,1.9); }
    stack(18.2,-14.6,1.3,'wrap'); stack(-.6,-17.6,1.1,'card');

    /* ---- cement in sacks on two pallets, which no bullet goes through: see "Cover" in README.md. No dice here, or
       everything after it would land elsewhere ---- */
    function cement(x,z,turn){                                // 2.5 m, along z at turn 0
      const at=(u,v)=>turn?[x+u,z+v]:[x+v,z+u], b=(mat,u,y,v,l,h,d,ry,tint)=>{ const [px,pz]=at(u,v); block(mat,px,y,pz,turn?l:d,h,turn?d:l,ry,tint); };
      for (const s of [-.63,.63]){
        for (const v of [-.33,0,.33]) b(M.wood,s,0,v,1.2,.09,.1,0,.9); b(M.wood,s,.09,0,1.2,.03,.8,0,1);
        for (let r=0;r<7;r++) for (const v of [-.2,.2]) for (let i=0;i<2;i++){ const k=Math.sin(x+s*9+r*5.1+v*31+i*17); b(M.sack,s+(i-.5)*.59+k*.012,.12+r*.125,v+k*.014,.57,.118,.385,k*.03,.95+k*.07); }
      }
      stop('sand',x,0,z,turn?2.5:.82,1,turn?.82:2.5);
    }
    for (const [x,z,t] of [[-1.5,21.5,1],[17,5.5,1],[20,21,1],[-19.5,-22.5,0],[-18,23.5,1],[0,-22.5,0]]) cement(x,z,t);

    /* ---- signs ---- */
    {
      const S=1024, [c,x]=cvs(S), signs=['SORTING','RACKING','COLD STORE  −20°','PLANT ROOM','DISPATCH','CANTEEN','CONTROL ROOM','LOADING DOCK','1      2      3      4','MIND THE FORKLIFTS'], R=S/10;
      x.textAlign='center'; x.textBaseline='middle';
      signs.forEach((t,i)=>{ x.fillStyle=i===9?'#c99a1e':i===2?'#2c5f86':'#24384a'; x.fillRect(0,i*R,S,R); x.strokeStyle='rgba(235,235,225,.8)'; x.lineWidth=4; x.strokeRect(6,i*R+6,S-12,R-12);
        x.fillStyle=i===9?'#1c1a14':'#e6e6dc'; x.font=`bold ${R*.56}px "Arial Narrow", Arial, sans-serif`; x.fillText(t,S/2,i*R+R/2+3); });
      speckle(x,S,500,'30,26,20');
      const mat=std('metal',{map:finishTex(c,null,true),roughness:.6}), parts=[];
      const sign=(i,px,py,pz,turn,w=2.6,part=[0,1])=>{ const g=new THREE.PlaneGeometry(w,w*.1/(part[1]-part[0])), uv=g.attributes.uv; for (let k=0;k<4;k++) uv.setXY(k,part[0]+uv.getX(k)*(part[1]-part[0]),1-(i+1)/10+uv.getY(k)/10);
        g.rotateY(turn); g.translate(px,py,pz); parts.push(g); };
      const N=PI;                                             // which way a sign faces: 0 south, N north, ±N/2 east and west
      sign(0,-3.5,4.75,12.27,0,4.4); sign(7,-3.5,4.75,11.73,N,4.4); sign(1,-15,2.95,12.27,0,2.4); sign(4,15.25,2.95,12.27,0,2.6);
      sign(3,4.75,4.25,-11.73,0,3.6); sign(0,4.75,4.25,-12.27,N,3.6); sign(2,-19.2,2.95,-11.73,0,2.6); sign(5,15.25,2.95,-12.27,N,2.4); sign(2,-3.73,3.35,-19.5,N/2,2.8); sign(3,-4.37,3.35,-19.5,-N/2,2.6);
      sign(5,8.93,2.75,-7.5,-N/2,2); sign(4,8.93,2.75,6.7,-N/2,2); sign(6,13.23,DECK+2.5,0,-N/2,2.4); sign(9,0,3.1,Z1-.02,N,4.4); sign(9,X0+.02,3.3,0,N/2,4);
      const m=new THREE.Mesh(mergeGeoms(parts),mat); m.receiveShadow=true; scene.add(m);
      const big=[[-17,0],[-7,1],[7,2],[17,3]]; for (const [a,i] of big){ block(M.dark,a,4.2,Z1-.03,.9,.42,.05,0,1); }
    }

    /* ---- lamps, as you see them. Their light is baked ---- */
    const glow=(r,g,b)=>new THREE.MeshBasicMaterial({color:new THREE.Color(r,g,b),vertexColors:true}), lit=glow(1,1,1); lit.name='lamp';
    const bright=[], shine=(g,x,y,z,[r,gg,b],k)=>{ g.translate(x,y,z); const n=g.attributes.position.count, c=new Float32Array(n*3); for (let i=0;i<n;i++) c.set([r*k,gg*k,b*k],i*3); g.setAttribute('color',new THREE.BufferAttribute(c,3)); bright.push(g); };
    const SHADE=new THREE.CylinderGeometry(.13,.33,.3,20,1,true); M.shade=std('steel',{color:sRGB(0x3a4a44),side:THREE.DoubleSide,roughness:.6}); M.shade.vertexColors=true;
    for (const [x,y,z,,col] of high){
      put(SHADE,M.shade,x,y+.13,z,1,1,1); put(CYL,M.dark,x,y+.34,z,.12,.16,.12); put(ROD,M.dark,x,(y+.4+ROOF)/2,z,.012,ROOF-y-.4,.012);
      const g=new THREE.CircleGeometry(.28,20); g.rotateX(PI/2); shine(g,x,y+.02,z,col,5);
    }
    for (const [x,y,z,,col,t] of strips){ block(M.white,x,y,z,t?1.7:.3,.07,t?.3:1.7,0,1); shine(new THREE.BoxGeometry(t?1.6:.2,.03,t?.2:1.6),x,y-.015,z,col,3.2); if (y>5) for (const s of [-.7,.7]) put(ROD,M.dark,x+(t?s:0),(y+.07+(y>6.22?top:ROOF))/2,z+(t?0:s),.01,(y>6.22?top:ROOF)-y-.07,.01); }
    for (const [x,y,z,t] of exits){ put(BOX,M.dark,x,y,z,.5,.22,.08,0,t,0,1); const g=new THREE.PlaneGeometry(.42,.15); g.rotateY(t); shine(g,x+Math.sin(t)*.05,y,z+Math.cos(t)*.05,RED,2.2); }
    for (const [x,y,z] of screens){ const g=new THREE.PlaneGeometry(.64,.33); g.rotateY(PI/2); g.rotateZ(.18); shine(g,x,y,z,[.25,.7,.62],.8); }
    const lampMesh=new THREE.Mesh(mergeGeoms(bright),lit); scene.add(lampMesh);

    for (const [mat,geos] of heaps){ const m=new THREE.Mesh(mergeGeoms(geos),mat); m.castShadow=m.receiveShadow=true; scene.add(m); }

    /* What smooth floors, paint and your gun mirror on every level: a dim room and its lamps, instead of the sky. Only the
       camera that takes that one picture sees these (layer 2, see mirror.js). */
    {
      const dim=new THREE.Mesh(new THREE.BoxGeometry(44,7,56),new THREE.MeshBasicMaterial({side:THREE.BackSide,color:new THREE.Color(.16,.15,.14),fog:false})); dim.position.y=3.5;
      const up=new THREE.Mesh(mergeGeoms(SKYLIGHTS.map(([a,b,c,d])=>{ const g=new THREE.PlaneGeometry(b-a,d-c); g.rotateX(PI/2); g.translate((a+b)/2,6.9,(c+d)/2); return g; })),new THREE.MeshBasicMaterial({color:new THREE.Color(.9,1,1.15),fog:false}));
      const lights=new THREE.Mesh(lampMesh.geometry,new THREE.MeshBasicMaterial({vertexColors:true,fog:false}));
      farOff.splice(0,farOff.length,dim,up,lights);
      for (const m of farOff){ m.layers.set(2); scene.add(m); }
    }
  }

  window.IronholdMaps.define('depot',{
    slab:false, fence:false, district:false,
    hemi:{strength:.62}, bounce:{strength:.3}, fill:{strength:.3},   // only where baked light can't be used
    fog:{color:0x6f6c66,density:.0035},
    exposure:1.16, dust:.35, lamps,
    surfaces:['brick','concrete','containers','crates','guns','rust'],
    /* out in the dock, one on its own and a stack */
    containers:[[-13.2,0,19.2,1,2],[14.6,0,23.6,3,0],[14.6,2.85,23.6,3,1]],
    props:[['forklift',11,15.9,2.5]],
    routes:[
      [[-19.2,10.6],[-19.2,-10.6],[-15,-10.8],[-15,10.8]],    // racking, west aisles
      [[11,-9.6],[11,0],[11,4.6],[11,-4]],                    // gallery
      [[-3.5,8],[-3.5,-9.5],[4.4,-9.8],[4,8.6]],              // round the conveyor
      [[8,14.4],[18.5,14.4],[18.5,18],[8.4,19.5]],            // dock, east
      [[-19,-14],[-7.4,-14],[-7.4,-25.8],[-19,-25.6]],        // cold store
      [[0,-14.4],[8.6,-14.4],[8.8,-21],[0,-20.8]],            // plant room
      [[16.4,-5.4],[20,-5.4],[16,-11],[11,-4.6]],             // gallery, north
      [[-18.6,14.4],[-7,14.4],[-7.4,21.5],[-18.4,22.6]],      // dock, west
      [[11,5],[11,7.4],[16.4,6.8],[19.6,7.2]],                // dispatch
      [[-10.8,10.8],[-10.8,-10.8],[-4,-10.8],[-3.6,10.4]]     // racking and sorting
    ],
    upper:[1,6], deck:DECK,
    chargeSites:[[.5,20.5],[19.5,5]], holdZones:[[0,0],[20,25],[20,-25],[-20,-24.5],[-19,25],[0,-20.5],[.5,20.5],[19.5,5]],
    words:{sector:'DEPOT 7',place:'IRONHOLD FREIGHT',title:['FREIGHT','DEPOT'],end:'DEPOT 7 — FREIGHT WAREHOUSE'},
    sound:{tail:2.2,wet:.85,wind:.022,hum:.004},
    /* slowly up and down the sorting floor, above head height */
    menuCamera(t,camera){
      camera.position.set(-3.9+Math.sin(t*1.7)*1.1,4.3+Math.sin(t*1.31)*.35,9.4*Math.cos(t*2.2));
      camera.lookAt(3+Math.sin(t*1.1)*3,1.8,-7*Math.cos(t*2.2+.55));
    },
    build
  });
})();
