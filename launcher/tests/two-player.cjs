'use strict';
/* Plays a short match between two running copies, through the real pages.
 *   node two-player.cjs <host page> <join page> <chrome or edge> [pvp|gungame|coop]
 * Needs playwright-core. Start the copies with --no-browser first.
 */
const {chromium}=require('playwright-core');
const [,,H,C,executablePath,mode='pvp']=process.argv;
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
let timeline=async()=>{},shown=[];
(async()=>{
  const errs=[],sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const open=async(name,url)=>{const b=await chromium.launch({headless:process.env.HEADED!=='1',executablePath,args});
    const p=await(await b.newContext({viewport:{width:480,height:270}})).newPage();
    p.on('pageerror',e=>errs.push(`${name}: ${e.message}`));p.on('requestfailed',r=>errs.push(`${name} failed ${new URL(r.url()).pathname}`));
    // Counts messages by type, to show where a match that never starts gets stuck.
    await p.addInitScript(()=>{const n=window.__net={frames:0},add=k=>{n[k]=(n[k]||0)+1;},type=d=>{try{const m=JSON.parse(d);return m.type||m.kind+':'+m.state;}catch{return 'other';}};
      const W=window.WebSocket,send=W.prototype.send;W.prototype.send=function(d){add('out '+type(d));return send.call(this,d);};
      window.WebSocket=class extends W{constructor(...a){super(...a);add('opened');this.addEventListener('message',e=>add('in '+type(e.data)));this.addEventListener('close',()=>add('closed'));}};
      const tick=()=>{n.frames++;requestAnimationFrame(tick);};tick();
      // Once a second: when, longest gap between timers, messages out and in, match tick. Shown when a match fails.
      const line=window.__line=[],sum=w=>Object.entries(n).reduce((t,[k,v])=>k.startsWith(w)?t+v:t,0);let last=Date.now(),gap=0,was=[0,0,0];
      setInterval(()=>{const t=Date.now();gap=Math.max(gap,t-last);last=t;},50);
      setInterval(()=>{const now=[n.frames,sum('out '),sum('in ')];let at='-';try{const s=localMP.stats();at=(s.hostTick??s.snapshotTick)+(s.state||'?')[0];}catch{}
        line.push([Math.round(Date.now()/1000)%1000,gap,...now.map((v,i)=>v-was[i]),at].join(' '));gap=0;was=now;},1000);});
    await p.goto(url);return p;};
  // To the log only: second, longest gap in ms, frames, messages out, messages in, match tick and state.
  timeline=async both=>{for(const [i,p] of both.entries())console.error(`timeline ${mode} ${['host','client'][i]}: `+await Promise.race([sleep(15000).then(()=>'page not answering'),p.evaluate(()=>__line.join(' | '))]).catch(e=>e.message));};
  const h=await open('host',H),c=await open('client',C),both=shown=[h,c];
  await sleep(500);await h.check('#'+mode);await h.click('#hostGo');
  // Gun game has a lobby, where two can also start without bots.
  const lobby=mode==='gungame',show=lobby?'groupShow':'show';
  await h.waitForFunction(([box,id])=>!document.getElementById(box).hidden&&document.getElementById(id).textContent,[lobby?'lobby':'waiting',show],{timeout:25000});
  if(lobby)await h.selectOption('#fill','');
  await c.fill('#code',(await h.textContent('#'+show)).toLowerCase());await c.click('#join button');
  if(lobby){await h.waitForFunction(()=>document.getElementById('lobbyList').children.length===2&&!document.getElementById('go').disabled,null,{timeout:25000});await h.click('#go');}
  for(const p of both)await p.waitForURL(/index\.html\?/,{timeout:25000,waitUntil:'commit'}).catch(async()=>{throw Error('did not pair: '+(await p.innerText('main',{timeout:5000})).slice(0,400));});
  // Without a graphics card, setting up the first picture alone can take a minute.
  for(const p of both)await p.waitForFunction(()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function',null,{timeout:120000,polling:200});
  const load=await Promise.all(both.map(p=>p.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0],r=performance.getEntriesByType('resource').filter(e=>e.name.startsWith(location.origin));
    return `${Math.round(Math.max(n.responseEnd,...r.map(e=>e.responseEnd)))} of ${Math.round(n.loadEventEnd)} ms fetching`;})));
  // Software drawing is very slow, and this checks the match, not the picture.
  for(const p of both)await p.evaluate(()=>{const r=renderer.render.bind(renderer);let on=true;renderer.render=(...a)=>on&&r(...a);setTimeout(()=>on=false,300);startGame();});
  const T=Date.now(),took=()=>Math.round((Date.now()-T)/100)/10;
  const until=async(what,f)=>{for(const [i,p] of both.entries())await p.waitForFunction(f,null,{timeout:60000,polling:100}).catch(async()=>{
    const all=await Promise.all(both.map(q=>Promise.race([sleep(20000).then(()=>'page not answering'),q.evaluate(()=>{const s=localMP.stats();
      return {net:__net,connected:s.connected,state:s.state,tick:s.hostTick,seen:s.snapshotTick,started:G.started,running:G.running,paused:G.paused,frameP95:s.frameP95Ms,text:document.body.innerText.match(/NATIVE MOQ[^\n]*|LOCAL MOQ[^\n]*/)?.[0]};})])));
    throw Error(`${what} never happened for ${['host','client'][i]}: ${JSON.stringify(all)} errors ${JSON.stringify(errs)}`);});};
  await until('connecting',()=>localMP.stats().connected&&(localMP.stats().role==='host'||localMP.stats().snapshotTick>0));const linked=took();
  for(const p of both)await p.evaluate(()=>document.getElementById('mpReady').click());
  await until('the countdown',()=>localMP.stats().state==='playing'||localMP.isPlaying());const playing=took();
  for(const p of both)await p.evaluate(()=>{requestLock=()=>{};document.getElementById('mpReady').click();
    setInterval(()=>{if(!G.over){G.running=true;G.paused=false;}},50);
    let i=0;setInterval(()=>{i++;keys.KeyW=i%4<2;keys.KeyS=i%4>=2;keys.KeyD=i%2;keys.KeyA=!(i%2);},400);});
  const look=()=>Promise.all(both.map(p=>p.evaluate(()=>{const s=localMP.stats(),r=v=>v&&Math.round(v*10)/10;
    return {state:s.state,gunGame:localMP.gunGame,connected:s.connected,tick:s.hostTick??s.snapshotTick,frameP95:r(s.frameP95Ms),rtt:r(s.rttMs),updateP95:r(s.snapshotIntervalP95Ms)};})));
  // A match runs at 60 ticks a second. The joining player should keep getting
  // new ones, and still be close to the host at the end.
  const seen=[];for(const ms of [8000,8000,8000]){await sleep(ms);seen.push(await look());}
  const [a,b]=seen[2],behind=seen.map(([h,c])=>h.tick-c.tick);
  const ok=seen.every(s=>s.every(x=>x.state==='playing'&&x.connected&&x.gunGame===(mode==='gungame')))&&b.tick>seen[1][1].tick&&seen[1][1].tick>seen[0][1].tick&&behind[2]<60&&!errs.length;
  console.log(`${ok?'PASS':'FAIL'} ${mode} load ${load.join(' / ')} linked ${linked}s playing ${playing}s ticks behind ${behind} host ${JSON.stringify(a)} client ${JSON.stringify(b)} errors ${JSON.stringify(errs)}`);
  if(!ok)await timeline(both);
  process.exit(ok?0:1);
})().catch(async e=>{console.log('FAIL '+mode+' '+e.message.replace(/\s+/g,' '));await timeline(shown).catch(()=>{});process.exit(1);});
