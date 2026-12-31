/* changes level while the game runs: Medium must come back exactly, High must match a game that started on High; and with the light's file missing the game must look as it did */
const {open,level}=require('./lib.cjs');
const pic=p=>p.evaluate(()=>{const rt=new THREE.WebGLRenderTarget(480,270),b=new Uint8Array(480*270*4),o=[];for(const e of enemies)e.obj.visible=false;dustField.points.visible=false;sunShafts.forEach(m=>m.visible=false);for(const [x,z,y] of [[-26,-10,-2.2],[-13,3,2.6],[16,24,0]]){camera.position.set(x,1.65,z);camera.rotation.set(0,y,0,'YXZ');camera.updateMatrixWorld();skyUniforms.uTime.value=0;sortContainers(camera);renderer.shadowMap.needsUpdate=true;renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,camera);renderer.readRenderTargetPixels(rt,0,0,480,270,b);for(const v of b)o.push(v)}renderer.setRenderTarget(null);return o});
const d=(a,b)=>{let n=0,m=0;for(let i=0;i<a.length;i++){const x=Math.abs(a[i]-b[i]);if(x>1)n++;m=Math.max(m,x)}return (n/a.length*100).toFixed(3)+'% differ, most '+m};
const to=(p,l)=>p.evaluate(async l=>{setGraphics(GRAPHICS[l]);const t=performance.now();while(performance.now()-t<6000){__step(1);await new Promise(r=>setTimeout(r,50))}return IronholdLight.on},l);
(async()=>{const [m,h,x,o]=await Promise.all([open({w:480,h:270,hook:level('medium')}),open({w:480,h:270,hook:level('high')}),
 open({w:480,h:270,hook:level('high')+';{const f=fetch;window.fetch=(u,...a)=>/yard\\.bin/.test(u)?Promise.resolve(new Response("",{status:404})):f(u,...a)}'}),open({w:480,h:270,game:process.env.BEFORE,hook:level('high')})]);
 const m0=await pic(m.p),h0=await pic(h.p);console.log('missing file, against before:',d(await pic(x.p),await pic(o.p)));
 console.log('on',await to(m.p,'high'));console.log('switched to High against started on High:',d(await pic(m.p),h0));
 console.log('on',await to(m.p,'medium'));console.log('back on Medium against at first:',d(await pic(m.p),m0));
 for(const y of [m,h,x,o])await y.close()})();
