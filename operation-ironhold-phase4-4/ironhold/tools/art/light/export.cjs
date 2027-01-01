/* node export.cjs [map]   writes what a map's light is worked out from. scene.bin: every opaque triangle that is the
   same in three differently dealt rooms, with its average colour. What differs from room to room is left out.
   light.txt: the grid, sun, sky and lamps, for bake.c. light.json: the same settings and what stays put, for pack.py. */
const {open}=require('./lib.cjs'),fs=require('fs');
const dump=()=>{
 const out=[],cols=[],names=[],avg=new Map(),v=new THREE.Vector3(),rt=new THREE.WebGLRenderTarget(4,4,{type:THREE.FloatType}),sc=new THREE.Scene(),cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
 const mean=(map,r)=>{if(!map)return [1,1,1];if(avg.has(map))return avg.get(map);
  const big=new THREE.WebGLRenderTarget(256,256,{type:THREE.FloatType}),q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({map,fog:false,toneMapped:false}));
  const rep=map.repeat.clone();map.repeat.set(1,1);map.updateMatrix();q.frustumCulled=false;sc.add(q);renderer.setRenderTarget(big);renderer.clear();renderer.render(sc,cam);const d=new Float32Array(256*256*4);renderer.readRenderTargetPixels(big,0,0,256,256,d);sc.remove(q);map.repeat.copy(rep);map.updateMatrix();
  const s=[0,0,0];for(let i=0;i<d.length;i+=4)for(let k=0;k<3;k++)s[k]+=d[i+k]/65536;avg.set(map,s);renderer.setRenderTarget(null);return s};
 const boxMap=[...relief.map(r=>r[0])].filter(m=>/^container_/.test(m.name));
 const shown=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true},yard=mean(TEX.yard)[0];
 const own=new Set();for(const e of enemies)e.obj.traverse(o=>own.add(o));
 scene.updateMatrixWorld(true);
 scene.traverse(o=>{ if(!o.isMesh||own.has(o)||o.isSkinnedMesh)return; const m=o.material; if(Array.isArray(m)||!m.isMeshStandardMaterial&&!/^floor$/.test(m.name))return;
  const isBox=m.name==='container'&&o.isInstancedMesh; if(!isBox&&(!shown(o)||/^container_/.test(m.name)))return;
  if(m.transparent||m.alphaTest)return;
  let c=[m.color.r,m.color.g,m.color.b],t;
  if(isBox){let best=boxMap[0],bd=9;t=mean(boxMap[0].map);const want=m.color;for(const x of boxMap){const a=mean(x.map),n=Math.hypot(...a),w=Math.hypot(want.r,want.g,want.b),d=Math.hypot(a[0]/n-want.r/w,a[1]/n-want.g/w,a[2]/n-want.b/w);if(d<bd){bd=d;best=x}}t=mean(best.map);c=[best.color.r,best.color.g,best.color.b]}
  else t=mean(m.map);
  c=c.map((x,k)=>x*t[k]*(m===MAT.floor?yard:1)); names.push([m.name,m.color.getHexString(),c.map(x=>+x.toFixed(3)).join()].join(' '));
  const g=o.geometry,P=g.attributes.position,I=g.index,n=I?I.count:P.count,im=new THREE.Matrix4();
  for(let k=0;k<(o.isInstancedMesh?o.count:1);k++){ if(o.isInstancedMesh){o.getMatrixAt(k,im);im.premultiply(o.matrixWorld)}else im.copy(o.matrixWorld);
   for(let i=0;i<n;i++){v.fromBufferAttribute(P,I?I.getX(i):i).applyMatrix4(im);out.push(v.x,v.y,v.z)} for(let i=0;i<n;i+=3)cols.push(...c);}
 });
 const b64=a=>{const u=new Uint8Array(new Float32Array(a).buffer);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
 const spots=[...colliders.filter(c=>c.minY<=.22).map(c=>[(c.minX+c.maxX)/2,(c.minZ+c.maxZ)/2]),...extraShadows.map(e=>[e.x,e.z])].map(a=>a.map(v=>Math.round(v*50)).join());
 /* sun that has bounced counts for more than it should, so that its warmth shows; the sky is what open ground gets in the yard */
 const {light,lamps}=MAP,rgb=c=>[c.r,c.g,c.b];
 return {light,rows:[[...light.from,...light.cells,light.step,...light.ground,...MAP.sun.dir,...rgb(new THREE.Color(MAP.sun.color)).map(x=>x*MAP.sun.strength*(light.bounce??2.8)),...(light.sky||[.559,.631,.701]),lamps.length],
   ...lamps.map(l=>[...l.at,...l.color.map(x=>x*l.strength),l.radius??.1,...(l.dir||[0,-1,0]),l.cone??90])],spots,out:b64(out),cols:b64(cols),names:[...new Set(names)]};
};
(async()=>{const sets=await Promise.all(['a','b','c'].map(async r=>{const {p,close}=await open({w:320,h:180,qs:'?map='+(process.argv[2]||'yard'),room:r,seed:r.charCodeAt(0)*977,start:false});const d=await p.evaluate(dump);await close();
  const f=s=>new Float32Array(Uint8Array.from(Buffer.from(s,'base64')).buffer);if(r==='a')console.log(d.names.join('\n'));return [f(d.out),f(d.cols),new Set(d.spots),d]}));
 const key=(P,i)=>{let s='';for(let k=0;k<9;k++)s+=Math.round(P[i*9+k]*500)+',';return s};
 const has=sets.slice(1).map(([P])=>{const s=new Set();for(let i=0;i<P.length/9;i++)s.add(key(P,i));return s});
 const [P,C]=sets[0],rows=[];for(let i=0;i<P.length/9;i++){const k=key(P,i);if(has.every(h=>h.has(k)))rows.push(...P.subarray(i*9,i*9+9),...C.subarray(i*3,i*3+3))}
 const still=[...sets[0][2]].filter(k=>sets.every(s=>s[2].has(k)));fs.writeFileSync('light.json',JSON.stringify({...sets[0][3].light,still}));fs.writeFileSync('light.txt',sets[0][3].rows.map(r=>r.join(' ')).join('\n')+'\n');console.log(still.length,'of',sets[0][2].size,'footprints stay');
 fs.writeFileSync('scene.bin',Buffer.from(new Float32Array(rows).buffer));console.log('kept',rows.length/12);})();
