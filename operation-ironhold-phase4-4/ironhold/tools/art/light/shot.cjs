/* node shot.cjs OUT QS LEVEL x:z:yaw:pitch[:y] ...   pictures from the game, soldiers hidden unless SOLDIERS=1 */
const {open,level}=require('./lib.cjs');const [out,qs,l,...V]=process.argv.slice(2);
(async()=>{const {p,close}=await open({w:+(process.env.W||960),h:+(process.env.H||540),qs,hook:level(l)});
await p.addStyleTag({content:'body *:not(canvas){visibility:hidden!important} #c{visibility:visible!important}'});
for(let i=0;i<V.length;i++){const v=V[i].split(':').map(Number);
 await p.evaluate(([[x,z,y,pi,h],s])=>{enemies.forEach((e,k)=>{e.obj.visible=!!s&&k<1;if(!k){const d=6;e.obj.position.set(x-Math.sin(y-.22)*d,0,z-Math.cos(y-.22)*d);e.obj.rotation.y=y+2.6}});__seed(5);player.pos.set(x,h===undefined?player.pos.y:h,z);player.yaw=y;player.pitch=pi||0;player.vel&&player.vel.set(0,0,0);vmScene.visible=!!s;__step(3);
  camera.position.set(x,(h||0)+1.65,z);},[v,process.env.GUN]);
 await p.screenshot({path:`${out}${i}.png`});}
await close()})();
