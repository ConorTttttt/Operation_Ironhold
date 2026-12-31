/* Medium to High and back while the game runs: every frame that builds shaders, how many, and how long it took */
const {open,level}=require('./lib.cjs');
(async()=>{const {p,close}=await open({w:640,h:360,game:process.argv[2],hook:level('medium')+`;{const P=WebGL2RenderingContext.prototype,l=P.linkProgram;window.__links=0;P.linkProgram=function(x){window.__links++;return l.call(this,x)}}`});
for(const l of ['high','medium','high']){console.log(process.argv[3],'to',l,JSON.stringify(await p.evaluate(async l=>{const o=[];player.pos.set(-11,player.pos.y,4);player.yaw=.9;__step(2);__links=0;setGraphics(GRAPHICS[l]);const t=performance.now();while(performance.now()-t<9000){const a=performance.now();__step(1);const n=__links;__links=0;const ms=Math.round(performance.now()-a);if(n||ms>600)o.push([Math.round(a-t),'built '+n,ms+' ms']);await new Promise(r=>setTimeout(r,20))}return o},l)),await p.evaluate(()=>IronholdLight.on))}
await close()})();
