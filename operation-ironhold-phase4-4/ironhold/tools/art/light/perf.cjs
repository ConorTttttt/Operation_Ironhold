/* ms to draw the yard, today and baked, turn about. perf.cjs LEVEL */
const {open,level}=require('./lib.cjs');const lv=process.argv[2];
const V=[[-26,-10,-2.2],[-11,4,.9],[-12,-10,-.3],[-17,-12,2.5],[0,24,0],[16,24,0],[16,-3,3.14]];
(async()=>{const o=[await open({game:process.env.BEFORE,hook:level(lv)}),await open({hook:level(lv)})];
for(const x of o)await x.p.evaluate(()=>{for(const e of enemies)e.obj.visible=false;const rt=new THREE.WebGLRenderTarget(960,540),b=new Uint8Array(4);window.__t=([x,z,y],n)=>{camera.position.set(x,1.65,z);camera.rotation.set(0,y,0,'YXZ');camera.updateMatrixWorld();sortContainers(camera);const a=[];for(let i=0;i<n;i++){renderer.setRenderTarget(rt);const t=performance.now();renderer.clear();renderer.render(scene,camera);renderer.readRenderTargetPixels(rt,0,0,1,1,b);a.push(performance.now()-t)}return a}});
const T=[V.map(()=>[]),V.map(()=>[])];for(let r=0;r<8;r++)for(let v=0;v<V.length;v++)for(const k of r%2?[1,0]:[0,1]){const a=await o[k].p.evaluate(([v,n])=>__t(v,n),[V[v],r?3:1]);if(r)T[k][v].push(...a)}
const m=a=>a.sort((x,y)=>x-y)[a.length>>1];V.forEach((v,i)=>{const a=m(T[0][i]),b=m(T[1][i]);console.log(lv,v.join(),a.toFixed(1),b.toFixed(1),((b/a-1)*100).toFixed(0)+'%')});for(const x of o)await x.close()})();
