/* Glass, lamps and red barrels as you see and hear them: see breakables.js for what breaks and when.
 *
 * collect() runs once the map stands: it makes the numbered list that is the same for everyone, and
 * draws the glass. create() is the page's side: it is told which things are broken and shows that.
 */
(function(root,factory){
  const api=factory(root.IronholdBreakables);
  if(typeof window!=='undefined')window.IronholdBreakView=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Breakables){
  'use strict';
  const RED=0xb8402c,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const WIDE=1.35,SHARDS=11,SPAN=6+SHARDS*3; // metres; jagged pieces left in a frame; points kept for one pane
  const dice=n=>{let s=(n*48271+11)%2147483647;return ()=>(s=s*16807%2147483647)/2147483647;};

  /** Panes of up to WIDE metres. along 'x' or 'z': a wall that way at `at`, hole [from, to, bottom, top].
   *  along 'y': flat at height `at`, hole [x0, x1, z0, z1]. */
  function split({along,at,hole:[a,b,c,d],cols,painted}){
    const out=[],n=cols||Math.max(1,Math.round((b-a)/WIDE)),m=along==='y'?Math.max(1,Math.round((d-c)/2)):d-c>2.2?2:1,T=.015;
    for(let i=0;i<n;i++)for(let k=0;k<m;k++){
      const u0=a+(b-a)*i/n,u1=a+(b-a)*(i+1)/n,v0=c+(d-c)*k/m,v1=c+(d-c)*(k+1)/m;
      const box=along==='x'?[u0,u1,v0,v1,at-T,at+T]:along==='z'?[at-T,at+T,v0,v1,u0,u1]:[u0,u1,at-T,at+T,v0,v1];
      const [minX,maxX,minY,maxY,minZ,maxZ]=box;
      out.push({thing:{kind:'glass',minX,maxX,minY,maxY,minZ,maxZ},along,at,u0,u1,v0,v1,painted});
    }
    return out;
  }
  const place=(p,u,v)=>p.along==='x'?[u,v,p.at]:p.along==='z'?[p.at,v,u]:[u,p.at,v];

  /** What glass looks like: nearly clear, with a sheen in streaks and dirt along the edges. The corner at
   *  the top left is a broken edge, which is paler. */
  function glassPicture(cvs){
    const S=256,[c,x]=cvs(S),r=dice(5);x.clearRect(0,0,S,S);
    x.fillStyle='rgba(196,216,218,.17)';x.fillRect(0,0,S,S);
    for(let i=0;i<7;i++){const a=r()*S*1.4-S*.2,w=8+r()*34;x.fillStyle=`rgba(232,244,246,${.07+r()*.11})`;x.beginPath();x.moveTo(a,0);x.lineTo(a+w,0);x.lineTo(a+w-90,S);x.lineTo(a-90,S);x.fill();}
    for(let i=0;i<160;i++){x.fillStyle=`rgba(150,146,130,${.03+r()*.08})`;const q=r()*3;x.fillRect(r()*S,r()*S,q*3,q);}
    for(const [X,Y,W,H] of [[0,0,1,0],[0,S,1,0],[0,0,0,1],[S,0,0,1]]){const g=x.createLinearGradient(X,Y,X+(H?(X?-26:26):0),Y+(W?(Y?-26:26):0));
      g.addColorStop(0,'rgba(120,116,100,.34)');g.addColorStop(1,'rgba(120,116,100,0)');x.fillStyle=g;x.fillRect(0,0,S,S);}
    x.clearRect(0,0,32,32);x.fillStyle='rgba(214,232,232,.50)';x.fillRect(0,0,32,32);return c;
  }

  /* kit: {THREE, scene, colliders, cvs, finishTex, sRGB}, and what the map is made of:
   *   panes   [{along, at, hole, cols, painted}]     barrels [{mesh, at, x, y, z, color}], y at the middle
   *   lamps   the map's lamps                         beams [{mesh, lamp, from, count}], shines [{lamp, light}] */
  function collect({THREE,scene,colliders,cvs,finishTex,sRGB,panes,barrels,lamps,beams=[],shines=[]}){
    const things=[],parts=[],looks=[];
    const boxOf=b=>colliders.find(c=>Math.abs((c.minX+c.maxX)/2-b.x)<.02&&Math.abs((c.minZ+c.maxZ)/2-b.z)<.02&&Math.abs(c.minY-(b.y-.475))<.02&&c.maxY-c.minY<1);
    const part=b=>({box:boxOf(b),mesh:b.mesh,at:b.at});

    /* ---- barrels ---- */
    const reds=barrels.filter(b=>b.color===RED),band=reds.length?warning(reds):null;
    reds.forEach((b,i)=>{
      const on=barrels.filter(o=>o.color!==RED&&Math.abs(o.y-b.y-.95)<.1&&Math.hypot(o.x-b.x,o.z-b.z)<.66); // what stands on it goes too
      things.push({kind:'fuel',minX:b.x-.36,maxX:b.x+.36,minY:b.y-.475,maxY:b.y+.475,minZ:b.z-.36,maxZ:b.z+.36});
      parts.push([part(b),{mesh:band,at:i},...on.map(part)]);looks.push({kind:'fuel'});
    });
    /** A yellow band round each red barrel, so that everyone can tell which ones to shoot. */
    function warning(list){
      // The bottom H rows of the picture go round it twice, and are as wide as they are high.
      const S=512,H=90,[c,x]=cvs(S);x.fillStyle='#d9a514';x.fillRect(0,0,S,S);x.fillStyle='#17140e';x.textAlign='center';x.textBaseline='middle';x.translate(0,S-H);
      for(const u of [44,300]){x.save();x.translate(u,H/2+2);x.scale(.33,.33);x.beginPath();x.moveTo(0,-100);x.quadraticCurveTo(66,-16,46,46);x.quadraticCurveTo(30,92,0,92);x.quadraticCurveTo(-34,92,-46,46);x.quadraticCurveTo(-52,0,-24,-30);x.quadraticCurveTo(-16,0,0,2);x.quadraticCurveTo(14,-40,0,-100);x.fill();x.restore();
        x.font='bold 54px Arial';x.fillText('FUEL',u+112,H/2+4);}
      for(let i=0;i<S;i+=32)for(const y of [0,H-9]){x.beginPath();x.moveTo(i+8,y);x.lineTo(i+24,y);x.lineTo(i+16,y+9);x.lineTo(i,y+9);x.fill();}
      const g=new THREE.CylinderGeometry(.3635,.3635,.2,24,1,true),uv=g.attributes.uv,m=new THREE.MeshStandardMaterial({map:finishTex(c,null,true),roughness:.6,metalness:.05});m.name='metal';
      for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*2,uv.getY(i)*H/S);
      const mesh=new THREE.InstancedMesh(g,m,list.length),o=new THREE.Object3D();
      list.forEach((b,i)=>{o.position.set(b.x,b.y+.02,b.z);o.rotation.y=b.x*5+b.z;o.updateMatrix();mesh.setMatrixAt(i,o.matrix);});
      mesh.receiveShadow=true;mesh.frustumCulled=false;scene.add(mesh);return mesh;
    }

    /* ---- lamps: the glowing shapes near each, whichever mesh of the map they are in ---- */
    const groups=[];
    lamps.forEach((l,i)=>{const [x,y,z]=l.at,g=groups.find(g=>g.some(k=>{const a=lamps[k].at;return Math.hypot(a[0]-x,a[2]-z)<1&&Math.abs(a[1]-y)<.3;}));g?g.push(i):groups.push([i]);});
    const shapes=groups.map(()=>[]),glowing=[];
    scene.traverse(o=>{if(o.isMesh&&o.material.isMeshBasicMaterial&&(o.material.userData.glows||o.material.name==='lamp'))glowing.push(o);});
    for(const mesh of glowing){
      const p=mesh.geometry.attributes.position,ix=mesh.geometry.index,n=(ix||p).count,at=i=>ix?ix.getX(i):i;
      for(let i=0;i<n;i+=3){
        const c=[0,1,2].map(k=>(p.array[at(i)*3+k]+p.array[at(i+1)*3+k]+p.array[at(i+2)*3+k])/3);let best=-1,near=1.3;
        groups.forEach((g,k)=>{for(const l of g){const a=lamps[l].at,d=Math.hypot(a[0]-c[0],a[2]-c[2]);if(d<near&&Math.abs(a[1]-c[1])<.3){near=d;best=k;}}});
        if(best>=0)shapes[best].push([mesh,i]);
      }
    }
    const lens=[];
    groups.forEach((g,k)=>{
      const tris=shapes[k];if(!tris.length)return;
      const t={kind:'lamp',minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity,minZ:Infinity,maxZ:-Infinity},from=lens.length/3;
      for(const [mesh,i] of tris){const p=mesh.geometry.attributes.position,ix=mesh.geometry.index;
        for(let j=0;j<3;j++){const v=ix?ix.getX(i+j):i+j,[x,y,z]=[p.getX(v),p.getY(v),p.getZ(v)];lens.push(x,y,z);
          t.minX=Math.min(t.minX,x);t.maxX=Math.max(t.maxX,x);t.minY=Math.min(t.minY,y);t.maxY=Math.max(t.maxY,y);t.minZ=Math.min(t.minZ,z);t.maxZ=Math.max(t.maxZ,z);}}
      for(const a of ['X','Y','Z']){const m=(t['min'+a]+t['max'+a])/2,h=Math.max(.11,(t['max'+a]-t['min'+a])/2+.05);t['min'+a]=m-h;t['max'+a]=m+h;} // a little larger, or nobody would ever hit one
      things.push(t);parts.push([]);
      looks.push({kind:'lamp',lamps:g,tris:tris.map(([mesh,i])=>({mesh,i})),from,count:tris.length*3,beams:beams.filter(b=>g.includes(b.lamp)),shines:shines.filter(s=>g.includes(s.lamp))});
    });
    if(lens.length){ // the same shapes once they are dark. All gathered in one point until then
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(lens,3));g.computeVertexNormals();
      const was=g.attributes.position.array.slice(),dead=new THREE.Mesh(g,Object.assign(new THREE.MeshStandardMaterial({color:sRGB(0x23282a),roughness:.35,metalness:.1,side:THREE.DoubleSide}),{name:'glass'}));
      g.attributes.position.array.fill(0);dead.frustumCulled=false;scene.add(dead);for(const l of looks)if(l.kind==='lamp')Object.assign(l,{dead,was});
    }

    /* ---- glass, last, so that a map with too much of it still has all its barrels and lamps ---- */
    const all=panes.flatMap(split).slice(0,Breakables.MOST-things.length),meshes={};
    for(const painted of [false,true]){
      const list=all.filter(p=>!!p.painted===painted);if(!list.length)continue;
      const g=new THREE.BufferGeometry();for(const [k,n] of [['position',3],['normal',3],['uv',2]])g.setAttribute(k,new THREE.BufferAttribute(new Float32Array(list.length*SPAN*n),n));
      const m=painted?new THREE.MeshStandardMaterial({color:sRGB(0x66747b),roughness:.34,metalness:.10,side:THREE.DoubleSide}):
        new THREE.MeshStandardMaterial({map:finishTex(glassPicture(cvs),null,true),roughness:.12,metalness:.05,transparent:true,depthWrite:false,side:THREE.DoubleSide});
      m.name='glass';const mesh=new THREE.Mesh(g,m);mesh.frustumCulled=false;mesh.receiveShadow=true;if(!painted)mesh.renderOrder=3;scene.add(mesh);
      list.forEach((p,i)=>{p.mesh=mesh;p.from=i*SPAN;});meshes[painted]=mesh;
    }
    for(const p of all){p.n=things.length;things.push(p.thing);parts.push([]);looks.push({kind:'glass',pane:p});shape(p,false);}
    return {things,parts,looks,setGone:Breakables.remover(parts)};
  }

  /** Puts a pane in its frame, or only what is left of it there. The same jagged edge on every computer. */
  function shape(p,broken){
    const {position,normal,uv}=p.mesh.geometry.attributes,w=p.u1-p.u0,h=p.v1-p.v0,put=(k,u,v,s,t)=>{
      const i=p.from+k;position.setXYZ(i,...place(p,p.u0+u,p.v0+v));normal.setXYZ(i,...(p.along==='x'?[0,0,1]:p.along==='z'?[1,0,0]:[0,1,0]));uv.setXY(i,s,t);};
    for(let k=0;k<SPAN;k++)put(k,0,0,0,1);
    if(!broken)[[0,0],[w,0],[w,h],[0,0],[w,h],[0,h]].forEach(([u,v],k)=>put(k,u,v,u/w,v/h*.86));
    else{
      const r=dice(p.n+1),round=2*(w+h),edge=s=>{s=(s+round)%round;return s<w?[s,0]:s<w+h?[w,s-w]:s<2*w+h?[2*w+h-s,h]:[0,round-s];};
      for(let i=0;i<SHARDS;i++){
        if(r()<.22)continue;
        const s=round*(i+r()*.5)/SHARDS,long=round/SHARDS*(.5+r()*.75),a=edge(s),b=edge(s+long),m=edge(s+long*(.2+r()*.6)),in_=.05+r()*r()*Math.min(w,h)*.42,c=[w/2-m[0],h/2-m[1]],l=Math.hypot(...c)||1;
        if(Math.min(a[0]===b[0]?1:0,1)+Math.min(a[1]===b[1]?1:0,1)===0){const k=[a[0]===0||b[0]===0?0:w,a[1]===0||b[1]===0?0:h];put(6+i*3,...a,.02,.98);put(7+i*3,...k,.1,.98);put(8+i*3,...b,.02,.9);continue;} // round a corner
        put(6+i*3,...a,.02,.98);put(7+i*3,...b,.1,.98);put(8+i*3,m[0]+c[0]/l*in_,m[1]+c[1]/l*in_,.06,.9);
      }
    }
    for(const k of [position,normal,uv])k.needsUpdate=true;
  }

  /* page: {THREE, scene, FX, spark, LOOK, SFX, groundAt, lamps, light, renderer, colliders, half, shadow(n,yes), noise(at,r)} */
  function create(map,page){
    const {THREE,scene,FX,spark,LOOK,SFX,groundAt,lamps,light,renderer}=page,{things,looks,setGone}=map,rand=(a,b)=>a+Math.random()*(b-a);
    const shown=new Set(),expected=new Map(),fires=[];let known=new Set(),coming=[],mask='',lampsChanged=false,quiet=true,voxels=null;

    /* ---- pieces that fall: glass, and the plates of a barrel ---- */
    const at=new THREE.Vector3(),turn=new THREE.Quaternion(),twist=new THREE.Quaternion(),size=new THREE.Vector3(),m4=new THREE.Matrix4();
    function pool(geo,mat,most){
      const mesh=new THREE.InstancedMesh(geo,mat,most),list=Array.from({length:most},()=>null);let next=0;mesh.frustumCulled=false;mesh.receiveShadow=true;
      m4.makeScale(0,0,0);for(let i=0;i<most;i++)mesh.setMatrixAt(i,m4);mesh.count=0;scene.add(mesh);
      return {
        add(p){list[next]={...p,turn:new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0,6),rand(0,6),rand(0,6))),spin:new THREE.Vector3(rand(-1,1),rand(-1,1),rand(-1,1)).normalize(),rate:rand(4,15)};next=(next+1)%most;mesh.count=Math.max(mesh.count,next||most);},
        clear(){list.fill(null);next=mesh.count=0;},
        step(dt){
          let moved=false;
          for(let i=0;i<mesh.count;i++){
            const p=list[i];if(!p||p.still)continue;moved=true;
            p.vy-=14*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
            p.turn.premultiply(twist.setFromAxisAngle(p.spin,p.rate*dt));
            if(p.y<=p.floor+p.lie&&p.vy<0){
              p.y=p.floor+p.lie;
              if(p.vy<-2.5&&p.bounce){p.vy*=-p.bounce;p.vx*=.5;p.vz*=.5;p.rate*=.5;p.clink?.(p);}
              else{p.still=true;p.turn.setFromEuler(new THREE.Euler(-Math.PI/2+rand(-.06,.06),0,rand(0,6),'YXZ'));}
            }
            mesh.setMatrixAt(i,m4.compose(at.set(p.x,p.y,p.z),p.turn,size.set(p.w,p.h,1)));
          }
          if(moved)mesh.instanceMatrix.needsUpdate=true;
        }
      };
    }
    const sliver=new THREE.BufferGeometry();sliver.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.42,0,.5,-.3,0,-.1,.58,0],3));sliver.setAttribute('normal',new THREE.Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3));sliver.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,.5,1],2));
    const named=(m,name)=>Object.assign(m,{name});
    const glass=pool(sliver,named(new THREE.MeshStandardMaterial({color:0xbfd4d6,roughness:.1,metalness:.1,transparent:true,opacity:.46,side:THREE.DoubleSide}),'glass'),260);
    const plate=new THREE.CylinderGeometry(.36,.36,.5,5,1,true,-.55,1.1);plate.translate(0,0,-.34);
    const metal=pool(plate,named(new THREE.MeshStandardMaterial({color:0x1d1310,roughness:.85,metalness:.2,side:THREE.DoubleSide}),'metal'),30);
    const floorAt=(x,y,z)=>groundAt(x,z,y)??0;

    /* ---- the moment something breaks. dir: which way the bullet went, if that is known ---- */
    function shatter(p,dir){
      const w=p.u1-p.u0,h=p.v1-p.v0,mid=place(p,(p.u0+p.u1)/2,(p.v0+p.v1)/2),n=Math.round(clamp(w*h*13,7,24)),side=dir?Math.sign(p.along==='x'?dir.z:p.along==='z'?dir.x:dir.y)||1:0;
      const across=p.along==='x'?[0,1]:[1,0],floors=p.along==='y'?[0,0]:[-1,1].map(s=>floorAt(mid[0]+across[0]*s*.35,mid[1],mid[2]+across[1]*s*.35)),low=p.along==='y'?floorAt(mid[0],mid[1]-.4,mid[2]):0;
      if(!p.painted)for(let i=0;i<n;i++){
        const [x,y,z]=place(p,rand(p.u0,p.u1),rand(p.v0,p.v1)),s=side&&Math.random()<.75?side:Math.random()<.5?-1:1,v=rand(.3,2.6)*s,big=rand(.05,.19);
        glass.add({x,y,z,vx:across[0]*v+rand(-.5,.5),vy:p.along==='y'?rand(-2,0):rand(-.8,1.1),vz:across[1]*v+rand(-.5,.5),w:big,h:big*rand(.6,1.5),floor:p.along==='y'?low:floors[s<0?0:1],lie:.006,bounce:.22});
      }
      for(let i=0;i<n;i++){const [x,y,z]=place(p,rand(p.u0,p.u1),rand(p.v0,p.v1)),v=rand(.5,3.5)*(side||(Math.random()<.5?-1:1));
        FX.spawn(x,y,z,across[0]*v+rand(-.8,.8),rand(-.5,1.6),across[1]*v+rand(-.8,.8),{color:[.62,.70,.72],look:LOOK.chip[0],size:rand(.008,.022),life:rand(.4,.9),drag:.6,grav:-12,spin:rand(-18,18),bounce:.3});}
      SFX.glass(new THREE.Vector3(...mid),clamp(w*h/2,.35,1));
    }
    function lampBreaks(t,l){
      const c=Breakables.middle(t),long=Math.max(t.maxX-t.minX,t.maxZ-t.minZ),floor=floorAt(c.x,c.y,c.z),z=t.maxZ-t.minZ>t.maxX-t.minX;
      FX.spawn(c.x,c.y,c.z,0,0,0,{light:true,look:LOOK.star[Math.random()*4|0],color:[4,3.4,2.6],size:1.1,life:.07,drag:0,grav:0});
      for(let i=0;i<16;i++)spark(c.x+(z?0:rand(-.5,.5)*long),c.y,c.z+(z?rand(-.5,.5)*long:0),rand(-2.2,2.2),rand(-2.5,1.5),rand(-2.2,2.2),rand(.010,.020),rand(.25,.9),{bounce:.3});
      for(let i=0;i<10;i++){const big=rand(.03,.08);glass.add({x:c.x+(z?0:rand(-.5,.5)*long),y:c.y,z:c.z+(z?rand(-.5,.5)*long:0),vx:rand(-.9,.9),vy:rand(-1,.6),vz:rand(-.9,.9),w:big,h:big*1.4,floor,lie:.006,bounce:.25});}
      for(let i=0;i<3;i++)FX.spawn(c.x,c.y,c.z,rand(-.3,.3),rand(.1,.5),rand(-.3,.3),{color:[.30,.30,.30],size:.10,grow:.4,life:rand(.8,1.5),drag:2,grav:.15,drift:.6,spin:rand(-.5,.5),alpha:.30});
      SFX.lampOut(new THREE.Vector3(c.x,c.y,c.z));
    }
    /** The blast itself is drawn like a grenade's, by the page. This is what makes it a barrel's. */
    function barrelBursts(t){
      const c=Breakables.middle(t),floor=floorAt(c.x,t.minY+.2,c.z);
      FX.spawn(c.x,c.y+.6,c.z,0,1.2,0,{light:true,look:LOOK.glow[0],color:[2.6,1.0,.28],size:6.5,grow:3,life:.32,drag:0,grav:0});
      for(let i=0;i<9;i++){const a=rand(0,6.283),s=rand(.5,3.4);FX.spawn(c.x,c.y+rand(0,.5),c.z,Math.cos(a)*s,rand(2.5,7),Math.sin(a)*s,{color:[.10,.09,.08],size:rand(.6,1.0),grow:rand(1.2,2.2),life:rand(1.4,2.6),drag:3.2,grav:1.1,drift:1.4,spin:rand(-.7,.7),alpha:.66,hot:rand(.9,1.5)});}
      for(let i=0;i<5;i++){const a=rand(0,6.283),s=rand(2,6.5);metal.add({x:c.x,y:c.y,z:c.z,vx:Math.cos(a)*s,vy:rand(4,9),vz:Math.sin(a)*s,w:rand(.35,.8),h:rand(.4,.9),floor,lie:.04,bounce:.3,clink:p=>SFX.bounce(new THREE.Vector3(p.x,p.y,p.z))});}
      fires.push({x:c.x,y:floor,z:c.z,left:rand(4,6),next:0});if(fires.length>8)fires.shift();
    }
    function burn(dt){
      for(const f of fires){
        f.left-=dt;f.next-=dt;if(f.next>0)continue;f.next=.07;const k=clamp(f.left/2,.25,1);
        FX.spawn(f.x+rand(-.3,.3),f.y+.08,f.z+rand(-.3,.3),0,rand(.5,1.1),0,{light:true,look:LOOK.glow[0],color:[1.5*k,.52*k,.12*k],size:rand(.22,.45)*k,grow:-.2,life:rand(.25,.5),drag:0,grav:1});
        if(Math.random()<.45)FX.spawn(f.x+rand(-.2,.2),f.y+.35,f.z+rand(-.2,.2),0,rand(.7,1.2),0,{color:[.11,.10,.10],size:.18,grow:rand(.5,.9),life:rand(1,1.9),drag:.8,grav:.4,drift:1,spin:rand(-.5,.5),alpha:.30*k});
      }
      for(let i=fires.length;i--;)if(fires[i].left<=0)fires.splice(i,1);
    }

    /* ---- what is broken now ---- */
    /** loud: it has just happened, rather than long ago. */
    function set(n,yes,loud,dir){
      if(shown.has(n)===yes||!things[n])return;
      yes?shown.add(n):shown.delete(n);const l=looks[n],t=things[n];
      if(l.kind==='glass'){if(yes&&loud)shatter(l.pane,dir);shape(l.pane,yes);}
      else if(l.kind==='lamp'){
        lampsChanged=true;
        for(const {mesh,i} of l.tris){ // swap the glowing shape for the dark one
          const p=mesh.geometry.attributes.position,ix=mesh.geometry.index;
          if(ix){const key=mesh.geometry.userData;key.whole||=ix.array.slice();for(let k=0;k<3;k++)ix.array[i+k]=yes?key.whole[i]:key.whole[i+k];ix.needsUpdate=true;}
          else{const key=mesh.geometry.userData;key.whole||=p.array.slice();for(let k=0;k<9;k++)p.array[i*3+k]=yes?key.whole[i*3+k%3]:key.whole[i*3+k];p.needsUpdate=true;}
        }
        const d=l.dead.geometry.attributes.position;for(let k=l.from*3;k<(l.from+l.count)*3;k++)d.array[k]=yes?l.was[k]:0;d.needsUpdate=true;
        for(const b of l.beams){const c=b.mesh.geometry.attributes.color;b.was||=c.array.slice(b.from*3,(b.from+b.count)*3);for(let k=0;k<b.was.length;k++)c.array[b.from*3+k]=yes?0:b.was[k];c.needsUpdate=true;}
        for(const s of l.shines){s.was||=s.light.clone();yes?s.light.set(0,0,0):s.light.copy(s.was);}
        if(yes&&loud)lampBreaks(t,l);
      }else{setGone(n,yes);page.shadow(n,yes);if(yes&&loud)barrelBursts(t);}
      if(yes&&loud&&Breakables.HEARD[l.kind])page.noise(Breakables.middle(t),Breakables.HEARD[l.kind]);
    }
    /** What lamplight stops at, in quarter metres: walls and floors. Lower things only have small shadows, which stay dark anyway. */
    function walls(){
      if(voxels)return voxels;
      const S=4,H=40,o=page.half+2,N=Math.ceil(o*2)*S,cells=new Uint8Array(N*N*H),c=(v,top)=>clamp(Math.floor(v),0,top-1);
      for(const b of page.solids()){
        if(b.maxY-b.minY<2&&!(b.maxX-b.minX>3&&b.maxZ-b.minZ>3&&b.minY>1))continue;
        for(let k=c((b.minZ+o)*S,N);k<=c((b.maxZ+o)*S-.01,N);k++)for(let j=c(b.minY*S,H);j<=c(b.maxY*S-.01,H);j++)cells.fill(1,(k*H+j)*N+c((b.minX+o)*S,N),(k*H+j)*N+c((b.maxX+o)*S-.01,N)+1);
      }
      return voxels={cells,N,H,S,o};
    }
    /** Shows a list of broken things, and what this player broke that the host hasn't told of yet. */
    function apply(now,loud){
      for(const n of things.keys()){
        const late=expected.get(n);if(late!==undefined&&(known.has(n)||now>late))expected.delete(n);
        set(n,known.has(n)||expected.has(n),loud);
      }
    }
    return {
      things,setGone,shown,
      /** From the host: the list as it was at `tick`. It is shown once the screen has got to that tick. */
      push(tick,text=''){if(text!==mask){mask=text;coming.push([tick,text]);}},
      /** This player's own bullet breaks glass and lamps at once. Barrels wait for the host. */
      mine(from,dir,reach,now){for(const [,n] of Breakables.passed(things,from,dir,reach,['glass','lamp']))if(!shown.has(n)){expected.set(n,now+1200);set(n,true,true,dir);}},
      /** tick: what the screen shows of thrown things, as a barrel's blast is one of them. */
      frame(dt,now,tick){
        let changed=false,jump=false;
        while(coming.length&&coming[0][0]<=tick){const next=coming.shift();known=Breakables.fromMask(next[1]);changed=true;jump=jump||quiet;quiet=false;}
        if(!coming.length&&tick>0)quiet=false;                          // nothing was broken when this player joined
        if(changed||expected.size)apply(now,!jump);
        if(lampsChanged){lampsChanged=false;light.out([...shown].flatMap(n=>looks[n].lamps||[]).map(i=>lamps[i]),walls());}
        light.frame(renderer);glass.step(dt);metal.step(dt);burn(dt);
      },
      /** The lamps that still burn. */
      lit:()=>{const off=new Set([...shown].flatMap(n=>looks[n].lamps||[]));return off.size?lamps.filter((l,i)=>!off.has(i)):lamps;},
      /** Another match. */
      clear(){coming=[];mask='';known=new Set();expected.clear();fires.length=0;quiet=true;glass.clear();metal.clear();apply(0,false);},
      /** Runs f while the map is whole. */
      whole(f){const gone=[...shown].filter(n=>looks[n].kind==='fuel');for(const n of gone)setGone(n,false);try{return f();}finally{for(const n of gone)setGone(n,true);}}
    };
  }
  return Object.freeze({collect,create});
});
