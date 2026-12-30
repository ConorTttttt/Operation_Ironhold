'use strict';
/* Plays a short match between two running copies, through the real pages.
 *   node two-player.cjs <host page> <join page> <chrome or edge> [pvp|coop]
 * Needs playwright-core. Start the copies with --no-browser first.
 */
const {chromium}=require('playwright-core');
const [,,H,C,executablePath,mode='pvp']=process.argv;
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
(async()=>{
  const errs=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const open=async(name,url)=>{const b=await chromium.launch({headless:process.env.HEADED!=='1',executablePath,args});
    const p=await(await b.newContext({viewport:{width:480,height:270}})).newPage();
    p.on('pageerror',e=>errs.push(`${name}: ${e.message}`));p.on('requestfailed',r=>errs.push(`${name} failed ${new URL(r.url()).pathname}`));
    await p.goto(url);return p;};
  const h=await open('host',H),c=await open('client',C),both=[h,c];
  await sleep(500);await h.click('#'+mode);
  await h.waitForFunction(()=>!document.getElementById('waiting').hidden&&document.getElementById('show').textContent,null,{timeout:25000});
  await c.fill('#code',(await h.textContent('#show')).toLowerCase());await c.click('#join button');
  for(const p of both)await p.waitForURL(/index\.html\?/,{timeout:25000}).catch(async()=>{throw Error('did not pair: '+(await p.innerText('main')).slice(0,400));});
  for(const p of both)await p.waitForFunction(()=>typeof localMP!=='undefined'&&typeof startGame==='function');
  // Software drawing is very slow, and this checks the match, not the picture.
  for(const p of both)await p.evaluate(()=>{const r=renderer.render.bind(renderer);let on=true;renderer.render=(...a)=>on&&r(...a);setTimeout(()=>on=false,300);startGame();});
  for(const p of both)await p.waitForFunction(()=>localMP.stats().connected||/VERIFIED/.test(document.body.innerText),null,{timeout:30000});
  await sleep(1500);for(const p of both)await p.evaluate(()=>document.getElementById('mpReady').click());await sleep(3500);
  for(const p of both)await p.evaluate(()=>{requestLock=()=>{};document.getElementById('mpReady').click();
    setInterval(()=>{if(!G.over){G.running=true;G.paused=false;}},50);
    let i=0;setInterval(()=>{i++;keys.KeyW=i%4<2;keys.KeyS=i%4>=2;keys.KeyD=i%2;keys.KeyA=!(i%2);},400);});
  await sleep(12000);
  const [a,b]=await Promise.all(both.map(p=>p.evaluate(()=>{const s=localMP.stats();return {state:s.state,tick:s.hostTick??s.snapshotTick,seen:s.snapshotTick,rtt:Math.round(s.rttMs*10)/10,updateP95:s.snapshotIntervalP95Ms&&Math.round(s.snapshotIntervalP95Ms*10)/10};})));
  const ok=a.state==='playing'&&b.state==='playing'&&b.seen>400&&!errs.length;
  console.log(`${ok?'PASS':'FAIL'} ${mode} host ${JSON.stringify(a)} client ${JSON.stringify(b)} errors ${JSON.stringify(errs)}`);
  process.exit(ok?0:1);
})().catch(e=>{console.log('FAIL '+mode+' '+e.message.replace(/\s+/g,' '));process.exit(1);});
