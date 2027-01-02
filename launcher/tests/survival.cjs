'use strict';
/* Opens Survival from the real start page, alone or with others over the network drivers,
 * beats the first wave, then falls and looks at the end screen.
 *   IRONHOLD_MOQ_DRIVER=<driver> node survival.cjs <chrome or edge> [people 1-4] [map]
 * Needs playwright-core. Set IRONHOLD_THREE to a copy of three.min.js without internet access.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright-core');
const {createApp,fromRepository}=require('../app.cjs');
const [,,executablePath,people='1',map='yard']=process.argv,count=+people;
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,what)=>{if(!ok)throw Error(what);},errs=[];
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-survival-')),apps=[],pages=[];
  try{
    for(let i=0;i<count;i++){
      apps.push(await createApp({...fromRepository(),three:process.env.IRONHOLD_THREE||null,data:path.join(dir,'p'+i)}));
      const b=await chromium.launch({headless:true,executablePath,args}),p=await(await b.newContext({viewport:{width:640,height:360}})).newPage();
      p.on('pageerror',e=>errs.push(`page ${i+1}: ${e.message} ${(e.stack||"").split("\n").slice(1,3).join(" ").trim()}`));await p.goto(apps[i].url);pages.push(p);
    }
    const [h,...js]=pages,all=(f,x)=>Promise.all(pages.map(p=>p.evaluate(f,x)));
    const until=(what,f,ms=60000)=>Promise.all(pages.map(p=>p.waitForFunction(f,null,{timeout:ms,polling:100}).catch(async()=>{
      throw Error(`${what} never happened: ${JSON.stringify(await all(()=>typeof localMP==='undefined'?location.href:{...localMP.stats(),text:document.getElementById('objective').textContent}))}`);})));
    await sleep(500);await h.check('#survival');await h.check('#map-'+map);await h.click('#hostGo');await h.waitForFunction(()=>groupShow.textContent.length>10);
    const code=await h.textContent('#groupShow');
    for(const p of js){await p.fill('#code',code);await p.click('#join button');await p.waitForFunction(()=>!lobby.hidden);}
    check(await h.evaluate(()=>fills.hidden),'bots are offered');
    await h.waitForFunction(n=>lobbyList.querySelectorAll('.in').length===n&&!go.disabled,count);await h.click('#go');
    for(const p of pages)await p.waitForURL(/index\.html\?/,{timeout:25000,waitUntil:'commit'});
    await until('loading',()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function');
    await all(()=>{const r=renderer.render.bind(renderer);window.__draw=true;renderer.render=(...a)=>__draw&&r(...a);setTimeout(()=>__draw=false,300);requestLock=()=>{};startGame();});
    if(count>1){await until('connecting',()=>localMP.stats().connected&&(localMP.isHost||localMP.stats().snapshotTick>0));await all(()=>document.getElementById('mpReady').click());}
    await until('the start',()=>localMP.isPlaying());
    await all(()=>setInterval(()=>{if(!G.over){G.running=true;G.paused=false;}},50));
    check((await all(()=>localMP.survival&&localMP.count)).every(n=>n===count),'not Survival for '+count);
    await until('soldiers',()=>enemies.some(e=>!e.dead));
    await all(()=>{setInterval(()=>{if(localMP.isHost)for(const e of enemies)if(!e.dead&&!e.waiting)damageEnemy(e,500,false,null,null,localMP.me);},500);});
    await until('the end of the first wave',()=>/WAVE 2 IS COMING/.test(document.getElementById('objective').textContent));
    check((await all(()=>localMP.drops().length)).every(n=>n>0),'the soldiers left no guns');
    await all(()=>{if(localMP.isHost)for(const id of localMP.core().ids)localMP.core().damage(id,400,'test');});
    await until('the end',()=>G.over);await sleep(500);
    const end=await all(()=>[document.getElementById('endTitle').textContent,document.getElementById('sKills').textContent,localStorage.getItem('ironhold.survival.v1')]);
    check(end.every(e=>e[0]==='WAVE 1'&&/"wave":1/.test(e[2])),'end screen: '+JSON.stringify(end));check(!errs.length,'page errors '+errs);
    console.log(`PASS survival on ${map} with ${count}: ${JSON.stringify(end)}`);
  }finally{for(const p of pages)await p.context().browser().close().catch(()=>{});for(const a of apps)a.close();await sleep(500);fs.rmSync(dir,{recursive:true,force:true});}
  process.exit(0);
})().catch(e=>{console.log('FAIL '+e.message.slice(0,3000)+' errors '+errs.slice(0,5));process.exit(1);});
