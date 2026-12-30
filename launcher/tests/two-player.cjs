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
  for(const p of both)await p.waitForURL(/index\.html\?/,{timeout:25000,waitUntil:'commit'}).catch(async()=>{throw Error('did not pair: '+(await p.innerText('main',{timeout:5000})).slice(0,400));});
  // Without a graphics card, setting up the first picture alone can take a minute.
  for(const p of both)await p.waitForFunction(()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function',null,{timeout:120000,polling:200});
  const load=await Promise.all(both.map(p=>p.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0],r=performance.getEntriesByType('resource').filter(e=>e.name.startsWith(location.origin));
    return `${Math.round(Math.max(n.responseEnd,...r.map(e=>e.responseEnd)))} of ${Math.round(n.loadEventEnd)} ms fetching`;})));
  // Software drawing is very slow, and this checks the match, not the picture.
  for(const p of both)await p.evaluate(()=>{const r=renderer.render.bind(renderer);let on=true;renderer.render=(...a)=>on&&r(...a);setTimeout(()=>on=false,300);startGame();});
  const T=Date.now(),took=()=>Math.round((Date.now()-T)/100)/10;
  const until=async(what,f)=>{for(const [i,p] of both.entries())await p.waitForFunction(f,null,{timeout:120000,polling:100}).catch(async()=>{
    throw Error(`${what} never happened for ${['host','client'][i]}: ${JSON.stringify(await p.evaluate(()=>localMP.stats()))}`);});};
  await until('connecting',()=>localMP.stats().connected&&(localMP.stats().role==='host'||localMP.stats().snapshotTick>0));const linked=took();
  for(const p of both)await p.evaluate(()=>document.getElementById('mpReady').click());
  await until('the countdown',()=>localMP.stats().state==='playing'||localMP.isPlaying());const playing=took();
  for(const p of both)await p.evaluate(()=>{requestLock=()=>{};document.getElementById('mpReady').click();
    setInterval(()=>{if(!G.over){G.running=true;G.paused=false;}},50);
    let i=0;setInterval(()=>{i++;keys.KeyW=i%4<2;keys.KeyS=i%4>=2;keys.KeyD=i%2;keys.KeyA=!(i%2);},400);});
  await sleep(12000);
  const [a,b]=await Promise.all(both.map(p=>p.evaluate(()=>{const s=localMP.stats();return {state:s.state,tick:s.hostTick??s.snapshotTick,seen:s.snapshotTick,frameP95:Math.round(s.frameP95Ms),rtt:Math.round(s.rttMs*10)/10,updateP95:s.snapshotIntervalP95Ms&&Math.round(s.snapshotIntervalP95Ms*10)/10};})));
  const ok=a.state==='playing'&&b.state==='playing'&&b.seen>400&&!errs.length;
  console.log(`${ok?'PASS':'FAIL'} ${mode} load ${load.join(' / ')} linked ${linked}s playing ${playing}s host ${JSON.stringify(a)} client ${JSON.stringify(b)} errors ${JSON.stringify(errs)}`);
  process.exit(ok?0:1);
})().catch(e=>{console.log('FAIL '+mode+' '+e.message.replace(/\s+/g,' '));process.exit(1);});
