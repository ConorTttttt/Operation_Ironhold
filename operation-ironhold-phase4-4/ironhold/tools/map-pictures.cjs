/* Takes the pictures of each map for the start page, in the game itself.
 *   node tools/map-pictures.cjs <three.min.js r128> [map] [folder]
 * Needs Playwright. DRAFT=1 is small and quick, for trying views out.
 * Run it again after changing how a map looks. The views are VIEWS below; the words that go with them are in multiplayer/maps.js.
 */
let chromium;try{({chromium}=require('playwright'));}catch{({chromium}=require('playwright-core'));}
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..'),THREE_JS=path.resolve(process.argv[2]),only=process.argv[3],OUT=path.resolve(process.argv[4]||path.join(ROOT,'assets/maps/pictures'));
/* Where the camera stands, what it looks at, and its height of view in degrees. plan: from above, without anything higher than that many metres. */
const PLAN=(cut,high=110)=>[0,high,0, 0,0,0, 30,cut];
const VIEWS={
  yard:[[10,8,26, -4,1,-4, 52],[16.8,1.7,26, 15.5,1.9,0, 65],[-9,2,15, -22,3,-4, 65],PLAN(12)],
  depot:[[-4.2,4.4,9.5, 4,1.9,-8, 62],[18,3.4,13.5, -10,1,23, 62],[-20,2.6,-12.8, -8,1,-27, 62],PLAN(3.2)],
  night:[[3,7,27, 2,1.5,-12, 55],[-22,1.8,21, 0,2,-4, 62],[11,1.8,26, -4,2.5,-6, 62],PLAN(12)],
  harbour:[[4,7.5,36, -19,3.5,-3, 58],[-38.8,7.2,24, -31,2.5,-10, 70],[14,2,31, 30,2,11, 68],PLAN(13,170)],
  valley:[[-3,2.2,45, 9,3.6,18, 62],[1.5,2.2,-1, 2,2,-20, 66],[-5,2.4,-50, 9,1.6,-66, 62],[0,290,0, 0,0,0, 30,9]]
};
const MAPS=require('../multiplayer/maps.js').LIST.map(m=>m.id).filter(id=>!only||id===only);
const DRAFT=!!process.env.DRAFT,types={'.html':'text/html','.js':'text/javascript','.jpg':'image/jpeg','.png':'image/png'};
const server=http.createServer((q,s)=>{const u=decodeURIComponent(q.url.split('?')[0]).slice(1);
  try{let b=fs.readFileSync(u==='three.js'?THREE_JS:path.join(ROOT,u));
    if(u==='index.html')b=b.toString().replace(/https:[^"]*three\.min\.js/,'/three.js').replace('adaptive(rawFrameMs/1000, drawTime.ms);','');   // the same sharpness however slow
    s.setHeader('content-type',types[path.extname(u)]||'application/octet-stream');s.end(b);}catch{s.statusCode=404;s.end();}}).listen(0,'127.0.0.1');
(async()=>{
  const browser=await chromium.launch({...(process.env.CHROME&&{executablePath:process.env.CHROME}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
  fs.mkdirSync(OUT,{recursive:true});
  await Promise.all(MAPS.map(async map=>{
    const page=await(await browser.newContext({viewport:DRAFT?{width:800,height:450}:{width:1600,height:900}})).newPage();
    page.on('pageerror',e=>{console.error(map,e.message);process.exitCode=1;});
    if(!DRAFT)await page.addInitScript(()=>localStorage.setItem('ironhold.graphics.v2',JSON.stringify({pictures:2,shadows:2,shading:2,edges:2,sharp:1,extras:1,scans:1})));
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?menu=1&map=${map}`);
    await page.waitForFunction(()=>typeof MAP!=='undefined'&&typeof warmed!=='undefined'&&warmed,null,{timeout:90000});
    await page.evaluate(()=>{
      const style=document.createElement('style');style.textContent='body>*:not(#c){display:none!important}';document.head.append(style);
      renderScale=1;allocTargets();window.view=null;window.frames=0;const fog=scene.fog?.density;
      MAP.menuCamera=(t,c)=>{
        frames++;for(const e of enemies)e.obj.visible=false;
        if(!view)return;const [x,y,z,tx,ty,tz,fov,plan]=view;
        c.position.set(x,y,z);c.up.set(0,plan?0:1,plan?-1:0);c.lookAt(tx,ty,tz);BASE_FOV=fov+8;c.fov=fov;
        c.near=plan?y-plan:.14;c.updateProjectionMatrix();if(scene.fog)scene.fog.density=plan?0:fog;
      };
    });
    let i=0;
    for(const v of VIEWS[map]||[]){
      await page.evaluate(v=>{window.view=v;window.frames=0;},v);await page.waitForFunction(()=>frames>4,null,{timeout:60000});
      const plan=v[7];await page.screenshot({path:path.join(OUT,`${map}-${plan?'plan':++i}.jpg`),type:'jpeg',quality:80,...(plan&&{clip:{x:350,y:0,width:900,height:900}})});
    }
    if(fs.existsSync(path.join(OUT,map+'-1.jpg'))){ // and the first one small, to choose by
      await page.goto('about:blank');await page.setViewportSize({width:480,height:270});await page.setContent(`<style>body{margin:0}img{display:block;width:480px}</style><img src="data:image/jpeg;base64,${fs.readFileSync(path.join(OUT,map+'-1.jpg'),'base64')}">`);
      await page.waitForFunction(()=>document.images[0].complete);await page.screenshot({path:path.join(OUT,map+'-small.jpg'),type:'jpeg',quality:82});
    }
    console.log(map,i);
  }));
  await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1);});
