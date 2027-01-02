'use strict';
/* Free-for-all or 2v2 through the real pages and network drivers, where the host goes:
 * first cut off for a while, so they return to find another player hosting, and then
 * the new host quits for good. Linux only, as root, because it cuts the network with iptables.
 *   IRONHOLD_MOQ_DRIVER=<driver> node host-handover.cjs <chrome or edge> [teams|ffa]
 * With WEAK=1 the first player's connection loses packets in the lobby, so another should host
 * from the start. With REMATCH=1 nobody quits, and a second match is started instead. Needs playwright-core; set IRONHOLD_THREE as for group-match.cjs.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {chromium}=require('playwright-core');
const {createApp,fromRepository}=require('../app.cjs');
const [,,executablePath,game='ffa']=process.argv,count=game==='teams'?4:+(process.env.PLAYERS||3);
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,what)=>{if(!ok)throw Error(what);},errs=[],rules=[];
const rule=(on,...r)=>{execFileSync('iptables',[on?'-I':'-D','INPUT','-p','udp',...r,'-j','DROP']);if(on)rules.push(r);else rules.splice(rules.findIndex(x=>x.join()===r.join()),1);};
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-handover-')),apps=[],pages=[];
  try{
    for(let i=0;i<count;i++){
      apps.push(await createApp({...fromRepository(),three:process.env.IRONHOLD_THREE||null,data:path.join(dir,'p'+i)}));
      const b=await chromium.launch({headless:true,executablePath,args}),p=await(await b.newContext({viewport:{width:640,height:360}})).newPage();
      p.on('pageerror',e=>errs.push(`page ${i+1}: ${e.message}`));await p.goto(apps[i].url);pages.push(p);
    }
    const port=(i,place)=>String(47443+place*10+ +new URL(apps[i].url).port-8123),left=new Set(pages);
    const all=(f,x)=>Promise.all([...left].map(p=>p.evaluate(f,x)));
    const until=(what,f,x,ms=60000)=>Promise.all([...left].map(p=>p.waitForFunction(f,x,{timeout:ms,polling:50}).catch(async()=>{
      throw Error(`${what} never happened: ${JSON.stringify(await all(()=>typeof localMP==='undefined'?location.href:{host:localMP.hostId,...localMP.stats(),feed:UI.feed.innerText,life:document.getElementById('mpLife').textContent}))} ${errs}`);})));
    const [h,...js]=pages;
    await sleep(500);await h.check('#'+game);await h.click('#hostGo');await h.waitForFunction(()=>groupShow.textContent.length>10);
    const code=await h.textContent('#groupShow');
    if(process.env.WEAK)rule(true,'--dport',port(0,3),'-m','statistic','--mode','random','--probability','.5');
    for(const p of js){await p.fill('#code',code);await p.click('#join button');await p.waitForFunction(()=>!lobby.hidden);}
    await h.waitForFunction(n=>lobbyList.querySelectorAll('.in').length===n&&/will run the match|so your PC/.test(lobbyNote.textContent)&&!go.disabled,count);
    const note=await h.textContent('#lobbyNote');await sleep(2500);await h.click('#go');
    for(const p of pages)await p.waitForURL(/index\.html\?/,{timeout:25000,waitUntil:'commit'});
    while(rules.length)rule(false,...rules[0]);
    await until('loading',()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function');
    await all(()=>{const r=renderer.render.bind(renderer);window.__draw=true;renderer.render=(...a)=>__draw&&r(...a);setTimeout(()=>__draw=false,300);startGame();});
    const order=new URL(h.url()).searchParams.get('order').split(','),page=id=>pages[+id.slice(1)-1];
    check((order[0]==='p1')===!process.env.WEAK,'the wrong player hosts: '+order);
    await until('connecting',()=>localMP.stats().connected&&(localMP.isHost||localMP.stats().snapshotTick>0));
    await all(()=>document.getElementById('mpReady').click());await until('the countdown',()=>localMP.isPlaying());
    await all(()=>{requestLock=()=>{};document.getElementById('mpReady').click();
      // Walk about, and shoot at whoever is in plain view.
      setInterval(()=>{if(!G.over){G.running=true;G.paused=false;}},50);
      const ray=new THREE.Raycaster();let n=0,seen=null;
      setInterval(()=>{n++;const c=camera.position;seen=null;let best=1e9;
        for(const o of localMP.others)if(!o.friend&&o.avatar.visible){const t=o.avatar.position.clone();t.y+=1.1;const d=t.sub(c),l=d.length();ray.set(c,d.divideScalar(l));ray.far=l-.3;
          if(l<best&&!ray.intersectObjects(worldSolid,false).length){best=l;seen=o;}}
        keys.KeyW=true;if(!seen&&(Math.hypot(player.vel.x,player.vel.z)<1||n%25===0))player.yaw+=1.3+Math.random()*2;},100);
      setInterval(()=>{const w=WEAPONS[player.weapon];if(!w.mag)startReload();
        if(seen?.avatar.visible){const e=camera.position,p=seen.avatar.position,dx=p.x-e.x,dy=p.y+1.1-e.y,dz=p.z-e.z;player.yaw=Math.atan2(-dx,-dz);player.pitch=Math.atan2(dy,Math.hypot(dx,dz));player.triggerHeld=w.mag>0;player.triggerReleased=true;}
        else player.triggerHeld=false;},16);
      window.__tick=()=>{const s=localMP.stats();return localMP.isHost?s.hostTick:s.snapshotTick;};
      window.__lead=null;const note=feedNote;feedNote=t=>{if(/NOW THE HOST/.test(t))__lead??=performance.now()+performance.timeOrigin;note(t);};
      window.__pause=0;let was=0,at=performance.now();setInterval(()=>{const t=__tick(),now=performance.now();if(t>was&&localMP.isPlaying())at=now;was=t;__pause=Math.max(__pause,now-at);},20);});
    await sleep(2000);
    const look=()=>all(()=>({me:new URL(location).searchParams.get('you'),host:localMP.hostId,tick:__tick(),clock:G.time,pause:Math.round(__pause),table:localMP.standings().map(r=>[r.id,r.kills,r.deaths]).sort(),x:+player.pos.x.toFixed(1),z:+player.pos.z.toFixed(1)}));
    const agree=(s,host)=>{check(s.every(x=>x.host===host),'not all follow '+host+': '+JSON.stringify(s));check(s.every(x=>Math.abs(x.tick-s[0].tick)<40&&Math.abs(x.clock-s[0].clock)<1.5),'not in step: '+JSON.stringify(s));
      const sum=x=>x.table.reduce((n,r)=>n+r[1],0);check(Math.max(...s.map(sum))-Math.min(...s.map(sum))<=1,'scores differ: '+JSON.stringify(s));};
    for(let i=0;i<80&&!(await h.evaluate(()=>localMP.standings().some(r=>r.kills)));i++)await sleep(250);
    const before=await look();agree(before,order[0]);
    // 1. The host's network goes for 7 seconds.
    await all(()=>{__pause=0;});const old=page(order[0]),cut=[0,1,2].flatMap(k=>[['--dport',port(pages.indexOf(old),k)],['--sport',port(pages.indexOf(old),k)]]);
    for(const r of cut)rule(true,...r);left.delete(old);const T=Date.now();
    await until('a new host',id=>localMP.hostId===id&&localMP.isPlaying()&&localMP.stats().connected,order[1],12000);const took=Date.now()-T,leads=(await all(()=>__lead)).map(x=>Math.round(x-T));
    await sleep(Math.max(0,7000-(Date.now()-T)));const during=await look();agree(during,order[1]);
    check(during[0].table.every((r,i)=>r[1]>=before[0].table[i][1]),'score lost: '+JSON.stringify([before[0],during[0]]));check(during[0].tick>before[0].tick+60,'the match did not go on');const pause=Math.max(...during.map(x=>x.pause));
    const alone=await old.evaluate(()=>({tick:__tick(),life:document.getElementById('mpLife').textContent}));
    for(const r of cut)rule(false,...r);left.add(old);const B=Date.now();
    await until('the old host coming back',id=>localMP.hostId===id&&localMP.isPlaying()&&!player.dead,order[1],30000);const back=Date.now()-B;
    await sleep(3000);const after=await look();agree(after,order[1]);
    const moved=await old.evaluate(async()=>{const a=player.pos.clone();keys.KeyW=true;await new Promise(r=>setTimeout(r,900));return a.distanceTo(player.pos);});
    if(process.env.REMATCH){ // finish with everyone in, and play again under the same host
      await until('the end',()=>G.over,null,200000);await all(()=>document.getElementById('restartBtn').click());await sleep(1500);await all(()=>document.getElementById('mpReady').click());
      await until('a second match',id=>localMP.hostId===id&&localMP.isPlaying()&&localMP.scores().us===0,order[1]);check(!errs.length,'page errors '+errs);
      console.log(`PASS ${game}: order ${order}, "${note}", ${order[1]} took over and then hosted a second match`);return;
    }
    // 2. The new host closes the game.
    let ends='';
    await all(()=>{__pause=0;});const next=page(order[1]);left.delete(next);apps[pages.indexOf(next)].close();await next.context().browser().close();
    const C=Date.now(),third=order.find(id=>id!==order[1]);
    await until('the next host',id=>localMP.hostId===id&&localMP.isPlaying()&&localMP.stats().connected,third,12000);const again=Date.now()-C;
    await sleep(3000);const last=await look();agree(last,third);
    // 3. The match still ends for everyone with one result, and can be played again.
    await until('the end',()=>G.over,null,200000);await sleep(500);
    const end=await all(()=>({t:document.getElementById('endTitle').textContent,table:localMP.standings().map(r=>[r.id,r.kills,r.deaths]).sort()}));
    check(end.every(e=>JSON.stringify(e.table)===JSON.stringify(end[0].table)),'different results '+JSON.stringify(end));
    check(!errs.length,'page errors '+errs);ends=end.map(e=>e.t).join('/');
    console.log(`PASS ${game}: order ${order}, "${note}"\n  host cut off: ${order[1]} took over in ${took} ms, noticed after ${leads} ms, play stopped ${pause} ms; the cut-off host saw "${alone.life.replace(/\n/g,' ')}" and was back ${back} ms after the cut ended, moved ${moved.toFixed(1)} m\n  host quit: ${third} took over in ${again} ms, play stopped ${Math.max(...last.map(x=>x.pause))} ms\n  result ${ends} ${JSON.stringify(end[0].table)}`);
  }finally{while(rules.length)rule(false,...rules[0]);for(const p of pages)await p.context().browser().close().catch(()=>{});for(const a of apps)a.close();await sleep(300);fs.rmSync(dir,{recursive:true,force:true});}
  process.exit(0);
})().catch(e=>{console.log('FAIL '+e.message.slice(0,4000)+' errors '+errs.slice(0,5));process.exit(1);});
