'use strict';
/* One person plays each mode from the real start page: pick it, click "Play alone", and the game
 * starts with no code, lobby or connection. Bots or soldiers have to turn up and do something, and
 * the match has to go through its end screen and a rematch.
 *   node alone.cjs <chrome or edge> [modes, as in pvp,hold, or all] [map] [pictures folder]
 * Needs playwright-core, but no network driver. Set IRONHOLD_THREE to a copy of three.min.js without internet access.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright-core');
const {createApp}=require('../app.cjs'),{GAME}=require('../files.cjs');
const game=path.resolve(__dirname,'../..',GAME),Modes=require(path.join(game,'multiplayer/modes.js'));
const [,,executablePath,which='all',map='yard',pictures]=process.argv,ids=which==='all'?Modes.LIST.filter(m=>!m.hidden).map(m=>m.id):which.split(',');
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,what)=>{if(!ok)throw Error(what);};
async function play(app,id){
  const mode=Modes.get(id),{bots}=Modes.alone(id),errs=[];
  const b=await chromium.launch({headless:true,executablePath,args});
  try{
    const p=await(await b.newContext({viewport:{width:960,height:540}})).newPage();p.on('pageerror',e=>errs.push(e.message));
    const shot=async name=>{if(!pictures)return;await p.evaluate(()=>{window.__draw=true;});await sleep(2500);await p.screenshot({path:path.join(pictures,`${id}-${name}.png`)});await p.evaluate(()=>{window.__draw=false;});};
    const until=(what,f,x,ms=90000)=>p.waitForFunction(f,x,{timeout:ms,polling:100}).catch(async()=>{throw Error(`${what} never happened: ${JSON.stringify(await p.evaluate(()=>typeof G==='undefined'?location.href:{over:G.over,started:G.started,stats:localMP?.stats()}))} ${errs}`);});
    await p.goto(app.url);await sleep(400);await p.check('#'+id);if(!mode.map)await p.check('#map-'+map);
    check(await p.isVisible('#skill')===bots>0,'the bot level is '+(bots?'missing':'offered'));if(bots)await p.selectOption('#skill','hard');
    if(pictures)await p.screenshot({path:path.join(pictures,id+'-start.png')});
    await p.click('#aloneGo');await p.waitForURL(/index\.html\?/,{waitUntil:'commit'});const T=Date.now();
    await until('loading',()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function');
    const line=await p.evaluate(()=>{const r=renderer.render.bind(renderer);window.__draw=true;renderer.render=(...a)=>window.__draw&&r(...a);setTimeout(()=>window.__draw=false,300);requestLock=()=>{};
      const t=document.querySelector('.slug.br').textContent+' / '+document.querySelector('#startScreen .hint').textContent;startGame();return t;});
    if(id==='coop')check(await p.evaluate(()=>localMP===null),'co-op alone is not the soldier mission');
    await until('the start',()=>localMP?localMP.isPlaying():G.running||G.started);const took=Date.now()-T;
    await p.evaluate(()=>{setInterval(()=>{if(!G.over){G.running=true;G.paused=false;}},50);});
    let seen;
    if(bots){ // the player stands still, so whatever happens is the bots' doing
      check(await p.evaluate(()=>localMP.solo&&localMP.others.length)===bots,'wrong number of others');
      await sleep(2000);await shot('match');
      // Modes with a goal: a bot has to go for it. In the others, and in Hunted, someone has to be killed.
      await until('a bot doing what the mode is about',()=>{const s=localMP.scores();return s.us+s.them>0||localMP.standings().some(r=>r.name!=='YOU'&&r.kills>0);},null,150000);
      seen=await p.evaluate(()=>({scores:localMP.scores(),table:localMP.standings().map(r=>[r.name,r.kills,r.deaths])}));
      if(process.env.WHOLE){await until('the end',()=>G.over,null,560000);await sleep(800);await shot('end');
        seen.end=await p.evaluate(()=>[document.getElementById('endTitle').textContent,document.getElementById('endTag').textContent,localMP.scores()]);
        await p.evaluate(()=>document.getElementById('restartBtn').click());await until('a second match',()=>localMP.isPlaying()&&!G.over);}
    }else{
      await until('soldiers',()=>enemies.some(e=>!e.dead));await shot('match');
      seen=await p.evaluate(()=>({soldiers:enemies.filter(e=>!e.dead).length,alone:!localMP||localMP.count===1||localMP.others.length===0}));check(seen.alone,'not alone');
    }
    check(!errs.length,'page errors '+errs);return `PASS ${id} alone on ${mode.map||map}, playing after ${took} ms, "${line}": ${JSON.stringify(seen)}`;
  }finally{await b.close();}
}
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-alone-')),nobody=path.join(dir,'no-driver');fs.writeFileSync(nobody,'');
  const app=await createApp({game,driver:nobody,build:'test',data:dir,three:process.env.IRONHOLD_THREE||null});let bad=0;
  for(const id of ids)try{console.log(await play(app,id));}catch(e){bad++;console.log(`FAIL ${id}: ${e.message.slice(0,1500)}`);}
  app.close();await sleep(300);fs.rmSync(dir,{recursive:true,force:true});process.exit(bad?1:0);
})();
