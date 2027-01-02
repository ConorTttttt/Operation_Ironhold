/* The yard's collision, for the match worker, which has no scene to look at.
 * index.html must also run on its own as a single file, so it keeps its own copy
 * of the five functions below. map-collision.test.js fails if the two differ.
 */
(function(root,factory){
  const node=typeof require==='function'&&typeof module==='object',dep=(name,file)=>node?require(file):root[name]||root.window[name];
  const api=factory(dep('IronholdMaterials','./materials.js'),dep('IronholdBreakables','./breakables.js'));
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdMapCollision=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Materials,Breakables){
'use strict';
/** Plain data for every mesh that shots, footing or headroom are checked against.
 *  breakables: {things,parts}, see breakables.js. Call it while nothing is broken. */
function describe({THREE,colliders,worldSolid,groundMesh,ceilMesh,half=30,sites=null,zones=null,crawls=[],breakables=null}){
  const lists=[worldSolid,groundMesh,ceilMesh],index=new Map(),meshes=[];
  for(const m of lists.flat())if(!index.has(m)){
    index.set(m,meshes.length);m.updateMatrixWorld(true);
    const g=m.geometry,mats=[].concat(m.material);
    if(mats.some(x=>x.side!==mats[0].side))throw Error('mixed-side map mesh');
    meshes.push({position:new Float32Array(g.attributes.position.array),
      index:g.index?new Uint32Array(g.index.array):null,matrix:m.matrixWorld.toArray(),side:mats[0].side,matter:Materials.of(m),
      instances:m.isInstancedMesh?{count:m.count,matrix:new Float32Array(m.instanceMatrix.array)}:null});
  }
  const [solid,ground,ceiling]=lists.map(l=>l.map(m=>index.get(m)));
  return {colliders:colliders.map(c=>({...c})),meshes,solid,ground,ceiling,half,sites,zones,crawls,
    breakables:breakables&&{things:breakables.things.map(t=>({...t})),parts:breakables.parts.map(list=>list.map(({box,mesh,at})=>({box:colliders.indexOf(box),mesh:index.get(mesh),at})))}};
}
function fromData(THREE,data){
  const meshes=data.meshes.map(d=>{
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(d.position,3));
    if(d.index)g.setIndex(new THREE.BufferAttribute(d.index,1));
    const mat=new THREE.MeshBasicMaterial({side:d.side});
    const m=d.instances?new THREE.InstancedMesh(g,mat,d.instances.count):new THREE.Mesh(g,mat);
    if(d.instances)m.instanceMatrix.array.set(d.instances.matrix);
    m.userData.matter=d.matter;m.matrixAutoUpdate=false;m.matrixWorld.fromArray(d.matrix);return m;
  });
  const pick=list=>list.map(i=>meshes[i]);
  const b=data.breakables,breakables=b?{things:b.things,parts:b.parts.map(list=>list.map(({box,mesh,at})=>({box:data.colliders[box],mesh:meshes[mesh],at})))}:null;
  return create({THREE,half:data.half,sites:data.sites,zones:data.zones,crawls:data.crawls,breakables,colliders:data.colliders,worldSolid:pick(data.solid),
    groundMesh:pick(data.ground),ceilMesh:pick(data.ceiling)});
}
/** Finds everything a bullet would go into along a line, from the meshes in `solids` at that moment.
 *  Returns look(origin,dir,range,pierce): a list of {object,matter,in,out,enter,leave}, nearest first.
 *  in and out are metres from the origin; enter and leave are the raycast hits there. out is
 *  Infinity where there is no far side, or when a bullet of that force can't get in anyway. */
function bulletLook(THREE,solids){
  const ray=new THREE.Raycaster(),from=new THREE.Vector3(),way=new THREE.Vector3(),BEYOND=20;
  const a=new THREE.Vector3(),corners=hit=>{const p=hit.object.geometry.attributes.position;return [hit.face.a,hit.face.b,hit.face.c].map(i=>a.fromBufferAttribute(p,i).toArray().join());};
  /* A line exactly along the edge between two triangles meets both, which is one surface, not two. */
  const same=(h,k)=>Math.abs(h.distance-k.distance)<1e-6&&h.object===k.object&&h.instanceId===k.instanceId&&h.faceIndex!==k.faceIndex&&
    (c=>corners(k).filter(p=>c.includes(p)).length>1)(corners(h));
  const once=hits=>hits.filter((h,i)=>{for(let j=i-1;j>=0&&h.distance-hits[j].distance<1e-6;j--)if(same(h,hits[j]))return false;return true;});
  return function look(origin,dir,range,pierce=0){
    from.set(origin.x,origin.y,origin.z);way.set(dir.x,dir.y,dir.z);
    ray.set(from,way);ray.far=range;
    let hits=ray.intersectObjects(solids,false);
    if(!hits.length)return [];
    const first=hits[0],stops=Materials.of(first.object);
    if(!Materials.enters(stops,pierce))return [{object:first.object,matter:stops,in:first.distance,out:Infinity,enter:first,leave:null}];
    hits=once(hits);
    // The far sides face away, so they are seen by looking back from the other end.
    const far=range+BEYOND;
    from.addScaledVector(way,far);ray.set(from,way.negate());ray.far=far;
    const back=once(ray.intersectObjects([...new Set(hits.map(h=>h.object))],false));
    const things=new Map();
    for(const [list,into] of [[hits,1],[back,-1]])for(const hit of list){
      const key=hit.object.uuid+(hit.instanceId??'');let t=things.get(key);if(!t)things.set(key,t=[]);
      t.push({at:into>0?hit.distance:far-hit.distance,into,hit});
    }
    const out=[];
    for(const sides of things.values()){
      sides.sort((p,q)=>Math.abs(p.at-q.at)<1e-6?q.into-p.into:p.at-q.at);
      // One mesh can be many shapes, some inside each other: it ends where the last of them does.
      let depth=0,open=null,last=null;
      const close=side=>{out.push({object:open.hit.object,matter:Materials.of(open.hit.object),in:open.at,out:side?side.at:Infinity,enter:open.hit,leave:side?side.hit:null});open=last=null;depth=0;};
      for(const s of sides){
        if(s.into>0){if(!depth++)open=s;}
        else if(open){last=s;if(!--depth)close(s);}
      }
      if(open)close(last);
    }
    return out.sort((p,q)=>p.in-q.in);
  };
}
/** half: how far the map reaches from its middle, each way; sites: its chargeSites, zones: its holdZones, crawls: its low places (see maps.js). */
function create({THREE,colliders,worldSolid,groundMesh,ceilMesh,half=30,sites=null,zones=null,crawls=[],breakables=null}){
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const DOWN=new THREE.Vector3(0,-1,0),UPV=new THREE.Vector3(0,1,0),_tmpV=new THREE.Vector3();
  const _downRay=new THREE.Raycaster(new THREE.Vector3(),DOWN,0,90);
  const _upRay=new THREE.Raycaster(new THREE.Vector3(),UPV,0,12);
  const shotRay=new THREE.Raycaster();
  function blocked(x,z,y0,y1,radius){
    for (let i=0;i<colliders.length;i++){
      const c = colliders[i];
      if (y1 <= c.minY + 0.02 || y0 >= c.maxY - 0.02) continue;
      const cx = clamp(x,c.minX,c.maxX), cz = clamp(z,c.minZ,c.maxZ);
      const dx = x-cx, dz = z-cz;
      if (dx*dx + dz*dz < radius*radius) return true;
    }
    return false;
  }
  function depenetrate(pos, radius, y0, y1){
    for (let pass=0; pass<2; pass++){
      let moved = false;
      for (let i=0;i<colliders.length;i++){
        const c = colliders[i];
        if (y1 <= c.minY + 0.02 || y0 >= c.maxY - 0.02) continue;
        const cx = clamp(pos.x, c.minX, c.maxX), cz = clamp(pos.z, c.minZ, c.maxZ);
        const dx = pos.x - cx, dz = pos.z - cz;
        const d2 = dx*dx + dz*dz;
        if (d2 >= radius*radius) continue;
        moved = true;
        if (d2 > 1e-8){
          const d = Math.sqrt(d2), push = radius - d;
          pos.x += dx/d * push; pos.z += dz/d * push;
        } else {
          /* dead centre inside the box: leave by the nearest face */
          const l = pos.x - c.minX, r = c.maxX - pos.x;
          const b = pos.z - c.minZ, f = c.maxZ - pos.z;
          const m = Math.min(l, r, b, f);
          if (m === l)      pos.x = c.minX - radius;
          else if (m === r) pos.x = c.maxX + radius;
          else if (m === b) pos.z = c.minZ - radius;
          else              pos.z = c.maxZ + radius;
        }
      }
      if (!moved) break;
    }
  }
  function moveSlide(pos, dx, dz, radius, height){
    const y0 = pos.y + 0.30, y1 = pos.y + height - 0.05;   // ignore tiny lips
    /* If the mover is already intersecting something — spawned half inside a
       crate, shoved through a corner — then every candidate position also reads
       as blocked and it freezes on the spot for the rest of the round. It still
       has to move, but it must come out rather than continue through: letting it
       travel freely was how a body that clipped a corner could walk on through the
       inside of a container wall. */
    if (blocked(pos.x, pos.z, y0, y1, radius)){
      pos.x += dx; pos.z += dz;
      depenetrate(pos, radius, y0, y1);
      return;
    }
    /* Something is in the way: go round its corner or along its face. A hair of
       clearance keeps rounding from reading as inside it on the next step. */
    const x = pos.x, z = pos.z, to = {x:x+dx, z:z+dz};
    if (!blocked(to.x, to.z, y0, y1, radius)){ pos.x = to.x; pos.z = to.z; return; }
    depenetrate(to, radius+0.002, y0, y1);
    const mx = to.x-x, mz = to.z-z;
    if (mx*dx + mz*dz > 0 && Math.hypot(mx,mz) <= Math.hypot(dx,dz) + 0.003 && !blocked(to.x, to.z, y0, y1, radius)){
      pos.x = to.x; pos.z = to.z; return;
    }
    if (dx !== 0 && !blocked(pos.x+dx, pos.z, y0, y1, radius)) pos.x += dx;
    if (dz !== 0 && !blocked(pos.x, pos.z+dz, y0, y1, radius)) pos.z += dz;
  }
  function groundAt(x, z, maxY){
    _downRay.set(_tmpV.set(x, maxY + 0.12, z), DOWN);
    _downRay.far = 90;
    const hits = _downRay.intersectObjects(groundMesh, false);
    for (let i=0;i<hits.length;i++){
      if (hits[i].point.y <= maxY + 0.02) return hits[i].point.y;
    }
    return null;
  }
  function ceilingAt(x, z, headY){
    _upRay.set(_tmpV.set(x, headY-0.05, z), UPV);
    const hits = _upRay.intersectObjects(ceilMesh, false);
    return hits.length ? hits[0].point.y : Infinity;
  }
  function worldRayDistance(origin,dir,range){
    shotRay.set(new THREE.Vector3(origin.x,origin.y,origin.z),new THREE.Vector3(dir.x,dir.y,dir.z));
    shotRay.far=range;const hits=shotRay.intersectObjects(worldSolid,false);
    return hits.length?hits[0].distance:Infinity;
  }
  const bulletThrough=bulletLook(THREE,worldSolid);
  /** The first solid thing a thrown item meets, and which way that surface faces. */
  function surfaceAt(origin,dir,range){
    shotRay.set(new THREE.Vector3(origin.x,origin.y,origin.z),new THREE.Vector3(dir.x,dir.y,dir.z));
    shotRay.far=range;const hit=shotRay.intersectObjects(worldSolid,false)[0];
    if(!hit)return null;
    const n=hit.face.normal.clone();
    if(hit.instanceId!==undefined){const m=new THREE.Matrix4();hit.object.getMatrixAt(hit.instanceId,m);n.transformDirection(m);}
    n.transformDirection(hit.object.matrixWorld);
    return {distance:hit.distance,normal:{x:n.x,y:n.y,z:n.z}};
  }
  return {blocked,moveSlide,groundAt,ceilingAt,worldRayDistance,bulletThrough,surfaceAt,half,sites,zones,crawls,
    breakables:breakables&&{things:breakables.things,setGone:breakables.setGone||Breakables.remover(breakables.parts)}};
}
/** What the shared player movement needs to know about the map. */
function motorEnv({blocked,moveSlide,groundAt,ceilingAt,half,crawls=[]},{radius,standHeight,crouchHeight=1.08}){
  return {half,
    /** Is this where one has to crawl? */
    low:p=>crawls.some(([x0,z0,x1,z1])=>p.x>x0&&p.x<x1&&p.z>z0&&p.z<z1&&p.y<1),
    move:(p,dx,dz,height)=>{const v={x:p.x,y:p.y,z:p.z};moveSlide(v,dx,dz,radius,height);return v;},
    ground:groundAt,ceiling:ceilingAt,
    /** Is there room for someone this tall where they are? A hair thinner than what walls keep away. */
    fits:(p,height)=>!blocked(p.x,p.z,p.y+.30,p.y+height-.05,radius-.02),
    /** A ledge to climb onto, or null. dir: the way the player pushes, or null to go by where
     *  they look. most: how far above their feet it may be. */
    mantle:(p,dir=null,most=1.95)=>{
      const fx=dir?dir.x:-Math.sin(p.yaw),fz=dir?dir.z:-Math.cos(p.yaw);
      for(let i=0;i<3;i++){
        const reach=.55+i*.25,px=p.x+fx*reach,pz=p.z+fz*reach;
        const top=groundAt(px,pz,p.y+most);
        if(top===null||top-p.y<.45||top-p.y>most)continue;
        if(blocked(px,pz,top+.10,top+standHeight-.06,radius*.92))continue;
        const ahead=groundAt(px+fx*.35,pz+fz*.35,top+.35);
        if(ahead===null||ahead<top-.45){
          // A barrier too narrow to stand on: over it, when running at something low. The speed does the rest.
          if(dir&&most<1.5)return {x:px,y:top+.02,z:pz};
          continue;
        }
        return {x:px+fx*.28,y:top+.02,z:pz+fz*.28};
      }
      return dir&&over(p,dir,most);
    }
  };
  /** Over a wall with nothing to stand on: where it is cleared, or null. It has to be as wide as
   *  a body, no thicker than .8 m, and have room above it and a floor to come down to behind. */
  function over(p,dir,most){
    const at=(d,side=0)=>[p.x+dir.x*d-dir.z*side,p.z+dir.z*d+dir.x*side];
    const wall=side=>{for(let d=.4;d<.75;d+=.1)if(blocked(...at(d,side),p.y+.32,p.y+.5,.08))return true;return false;};
    if(!wall(-.25)||!wall(.25))return null;
    let tall=standHeight;
    const room=(d,y)=>!blocked(...at(d),y,y+tall-.05,radius*.92);
    const clear=y=>{for(let d=.1;d<=.95;d+=.17)if(!room(d,y))return false;return true;};
    const lowest=()=>{for(let y=p.y+.45;y<=p.y+most-.02;y+=.12)if(clear(y))return y;return null;};
    let top=lowest();
    if(top===null&&crouchHeight){tall=crouchHeight;top=lowest();} // through a window, tucked in
    if(top===null)return null;
    for(let i=0;i<5&&top-.02>=p.y+.45&&clear(top-.02);i++)top-=.02;
    for(let d=.8;d<1.7;d+=.1){
      const [x,z]=at(d);
      if(Math.max(Math.abs(x),Math.abs(z))>(half||30)-.8||!room(d,top))return null;
      const floor=groundAt(x,z,top);
      if(floor===null||top-floor>6||blocked(x,z,floor+.3,floor+standHeight-.05,radius))continue;
      // Something to stand on is a ledge, and a ceiling that isn't solid to walk into still counts.
      if(top-floor<.4||ceilingAt(x,z,top+.3)-top<tall)return null;
      return {x,y:top+.02,z,...(tall<standHeight&&{tuck:true})};
    }
    return null;
  }
}
return Object.freeze({describe,fromData,create,bulletLook,motorEnv});
});
