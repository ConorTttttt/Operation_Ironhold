/* how much a soldier differs from what is behind them, with and without the baked light. Prints per spot:
   difference (0-255, root mean square over the soldier), and average brightness of the soldier and of what is behind. */
const {open,level}=require('./lib.cjs');const lv=process.argv[2]||'medium';
/* eye x z yaw, distance to soldier */
const S=[[-18,-1,1.57,8],[-26,-10,-2.2,7],[-26,-10,-1.4,14],[-26,2,-.8,9],[-17,-12,2.5,10],[-17,4,.9,10],[-11,4,.9,12],[-5,-1,1.4,16],[-10,10,.6,14],[-13,-8,1.5,9],[-13,3,2.6,8],[-12,-10,-.3,9],[-22,-8,3.0,10],[-20,-4,-1.2,12],[16,24,0,10],[16,-6,3.14,7],[23,-20,1.2,3],[22.5,-8,-.6,7],[25,-9,0,5],[-2,-24,1.4,5],[6,-9,2.6,9],[16,20,0,16],[-25,-20,-1.5,12]];
const run=async game=>{const {p,close}=await open({w:800,h:450,game,hook:level(lv)});
 const r=await p.evaluate(S=>{vmScene.visible=false;dustField.points.visible=false;sunShafts.forEach(m=>m.visible=false);compMat.uniforms.grainAmount.value=0;
  const gl=renderer.getContext(),W=canvas.width,H=canvas.height;
  const pic=(s,show)=>{const [x,z,y,d]=s;enemies.forEach((e,k)=>{e.obj.visible=show&&!k;e.obj.position.set(x-Math.sin(y)*d,0,z-Math.cos(y)*d);e.obj.rotation.y=y+Math.PI});
   const put=()=>{player.pos.set(x,player.pos.y,z);player.yaw=y;player.pitch=0;};put();__seed(5);__step(2);
   enemies.forEach((e,k)=>{e.obj.visible=show&&!k;e.obj.position.set(x-Math.sin(y)*d,0,z-Math.cos(y)*d)});put();__step(1);const b=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,b);return b};
  return S.map(s=>{const a=pic(s,true),b=pic(s,false);let n=0,q=0,la=0,lb=0;const L=(u,i)=>.21*u[i]+.72*u[i+1]+.07*u[i+2];
   for(let i=0;i<a.length;i+=4){const d=Math.hypot(a[i]-b[i],a[i+1]-b[i+1],a[i+2]-b[i+2]);const X=(i/4)%W;if(d>3&&Math.abs(X-W/2)<W*.16){n++;q+=d*d;la+=L(a,i);lb+=L(b,i)}}return [n,Math.sqrt(q/n),la/n,lb/n]})},S);await close();return r};
(async()=>{const [a,b]=await Promise.all([run(process.env.BEFORE),run()]);let R=0,m=0;const rows=[];
 S.forEach((s,i)=>{const f=x=>x.map(v=>v.toFixed(0).padStart(5)).join('');console.log(s.join().padEnd(18),'today',f(a[i]),'  baked',f(b[i]),'  ',(b[i][1]/a[i][1]).toFixed(2));if(a[i][0]>200&&a[i][0]<4000){R+=Math.log(b[i][1]/a[i][1]);m++}});console.log(lv,'average ratio',Math.exp(R/m).toFixed(2))})();
