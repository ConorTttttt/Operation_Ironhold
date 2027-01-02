'use strict';
/* A match where bots take the empty places, through the real pages and network drivers.
 *   IRONHOLD_MOQ_DRIVER=<driver> node bots.cjs <chrome or edge> [teams|ffa|charge] [people, 1 to 4, or 8 in charge] [pictures folder]
 * With QUIT=1 (three or four people) one player's game hangs for ten seconds, so that a bot plays for them
 * until they are back. Then the host closes the game, the next host has to bring the bots back and
 * replace the old one, and a rematch starts without them. Needs playwright-core; set IRONHOLD_THREE as for group-match.cjs.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright-core');
const {createApp,fromRepository}=require('../app.cjs'),{Modes}=require('../pairing.cjs');
const [,,executablePath,game='teams',n='2',pictures]=process.argv,people=+n,places=Modes.mostOf(Modes.get(game));
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,what)=>{if(!ok)throw Error(what);},errs=[];
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-bots-')),apps=[],pages=[];
  try{
    for(let i=0;i<people;i++){
      apps.push(await createApp({...fromRepository(),three:process.env.IRONHOLD_THREE||null,data:path.join(dir,'p'+i)}));
      const b=await chromium.launch({headless:true,executablePath,args}),p=await(await b.newContext({viewport:{width:960,height:540}})).newPage();
      p.on('pageerror',e=>errs.push(`page ${i+1}: ${e.message}`));await p.goto(apps[i].url);pages.push(p);
    }
    const left=new Set(pages),all=(f,x)=>Promise.all([...left].map(p=>p.evaluate(f,x)));
    const until=(what,f,x,ms=90000)=>Promise.all([...left].map(p=>p.waitForFunction(f,x,{timeout:ms,polling:100}).catch(async()=>{
      throw Error(`${what} never happened: ${JSON.stringify(await all(()=>typeof localMP==='undefined'?document.querySelector('main')?.innerText:{host:localMP.hostId,...localMP.stats(),text:document.getElementById('mpLobbyText').textContent,life:document.getElementById('mpLife').textContent}))} ${errs}`);})));
    const [h,...js]=pages,shot=async(p,name,draw=true)=>{if(!pictures)return;if(draw){await p.evaluate(()=>{__draw=true;});await sleep(1500);}await p.screenshot({path:path.join(pictures,`${game}-${people}-${name}.png`)});if(draw)await p.evaluate(()=>{__draw=false;});};
    await sleep(500);await h.check('#'+game);await h.click('#hostGo');await h.waitForFunction(()=>groupShow.textContent.length>10);
    const code=await h.textContent('#groupShow');
    for(const p of js){await p.fill('#code',code);await p.click('#join button');await p.waitForFunction(()=>!lobby.hidden);}
    await h.selectOption('#fill','hard');
    await h.waitForFunction(n=>[...lobbyList.children].filter(l=>l.textContent.startsWith('Bot')).length===n&&!go.disabled,places-people);
    const list=await h.innerText('#lobbyList');await shot(h,'lobby',false);await h.click('#go');
    for(const p of pages)await p.waitForURL(/index\.html\?/,{timeout:25000,waitUntil:'commit'});
    await until('loading',()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function');
    await all(()=>{const r=renderer.render.bind(renderer);window.__draw=true;renderer.render=(...a)=>__draw&&r(...a);setTimeout(()=>__draw=false,300);requestLock=()=>{};startGame();});
    if(people>1){await until('connecting',()=>localMP.stats().connected&&(localMP.isHost||localMP.stats().snapshotTick>0));await all(()=>document.getElementById('mpReady').click());}
    await until('the match',()=>localMP.isPlaying());
    await all(()=>{
      document.getElementById('mpReady').click();setInterval(()=>{if(!G.over&&!window.__rest){G.running=true;G.paused=false;}},50);
      // Walk about, and shoot at whoever is in plain view.
      const ray=new THREE.Raycaster();let n=0,seen=null;window.__tick=()=>{const s=localMP.stats();return localMP.isHost?s.hostTick:s.snapshotTick;};
      setInterval(()=>{n++;const c=camera.position;seen=null;let best=1e9;
        for(const o of localMP.others)if(!o.friend&&o.avatar.visible){const t=o.avatar.position.clone();t.y+=1.1;const d=t.sub(c),l=d.length();ray.set(c,d.divideScalar(l));ray.far=l-.3;
          if(l<best&&!ray.intersectObjects(worldSolid,false).length){best=l;seen=o;}}
        keys.KeyW=true;if(!seen&&(Math.hypot(player.vel.x,player.vel.z)<1||n%25===0))player.yaw+=1.3+Math.random()*2;},100);
      setInterval(()=>{const w=WEAPONS[player.weapon];if(!w.mag)startReload();
        if(seen?.avatar.visible){const e=camera.position,p=seen.avatar.position,dx=p.x-e.x,dy=p.y+1.1-e.y,dz=p.z-e.z;player.yaw=Math.atan2(-dx,-dz);player.pitch=Math.atan2(dy,Math.hypot(dx,dz));player.triggerHeld=w.mag>0;player.triggerReleased=true;}
        else player.triggerHeld=false;},16);
    });
    await sleep(15000);
    const look=()=>all(()=>({host:localMP.hostId,tick:__tick(),step:localMP.stats().simP95Ms,rtt:localMP.stats().rttMs,names:localMP.standings().map(r=>r.name).sort(),table:localMP.standings().map(r=>[r.id,r.kills,r.deaths]).sort()}));
    const a=await look();await sleep(1000);const b=await look();
    check(b.every((x,i)=>x.tick-a[i].tick>40&&x.tick-a[i].tick<90),'not running at full speed '+JSON.stringify([a,b]));
    check(b.every(x=>x.names.filter(n=>n.startsWith('BOT')).length===places-people),'names '+JSON.stringify(b));
    await shot(h,'match');
    let note='';
    if(people===1){ // alone, pausing stops everything
      await h.evaluate(()=>{window.__rest=true;G.paused=true;});await sleep(500);const from=(await look())[0].tick;await sleep(4000);
      check((await look())[0].tick===from,'the match went on while paused');await h.evaluate(()=>{__rest=false;});await sleep(1000);check((await look())[0].tick>from+20,'the match did not go on');note=' paused and went on,';
    }
    if(process.env.QUIT){
      const order=new URL(h.url()).searchParams.get('order').split(','),old=pages[+order[0].slice(1)-1],away=pages[+order[2].slice(1)-1],label=id=>'PLAYER '+id.slice(1)+' (BOT)';
      const named=(what,id,yes)=>until(what,([n,yes])=>localMP.standings().some(r=>r.name===n)===yes,[label(id),yes],20000);
      left.delete(away);const hang=away.evaluate(()=>{const t=Date.now();while(Date.now()-t<10000);}),H=Date.now();
      await named('a bot for the player who hangs',order[2],true);const stood=Date.now()-H;await shot([...left][0],'replaced');await hang;
      left.add(away);await named('their return',order[2],false);await until('playing again',()=>localMP.isPlaying()&&localMP.stats().connected);
      const score=(await look())[0].table.find(r=>r[0]===order[2]),before=await away.evaluate(()=>camera.position.toArray());await sleep(3000);
      const after=await away.evaluate(()=>[camera.position.toArray(),localMP.standings().find(r=>r.name==='YOU').deaths]);
      check(Math.hypot(before[0]-after[0][0],before[2]-after[0][2])>.3||after[1]>score[2],'the returned player is stuck '+JSON.stringify([before,after]));
      const was=(await look())[0];
      left.delete(old);const T=Date.now();apps[pages.indexOf(old)].close();await old.context().browser().close();
      await until('a new host',id=>localMP.hostId===id&&localMP.isPlaying()&&localMP.stats().connected,order[1],15000);const took=Date.now()-T;
      const where=()=>[...left][0].evaluate(()=>localMP.others.filter(o=>localMP.standings().find(r=>r.id===o.id).name.startsWith('BOT')).map(o=>o.avatar.position.toArray()));
      const x=await where();await sleep(6000) /* in charge the dead lie still */;const y=await where(),now=await look();
      check(x[game==='charge'?'some':'every']((p,i)=>Math.hypot(p[0]-y[i][0],p[2]-y[i][2])>.5),'the bots stand still '+JSON.stringify([x,y]));
      check(now.every(l=>l.host===order[1]&&l.tick>was.tick+120),'the match did not go on '+JSON.stringify(now));
      check(now[0].table.every((r,i)=>r[1]>=was.table[i][1]),'score lost');note=` ${order[1]} took over from ${order[0]} in ${took} ms with the bots, a bot played for ${order[2]} after ${stood} ms,`;
      await named('a bot for the old host',order[0],true);
    }
    await until('the end',()=>G.over,null,game==='charge'?560000:240000);await sleep(500);const end=await look();
    check(end.every(e=>JSON.stringify(e.table)===JSON.stringify(end[0].table)),'different results '+JSON.stringify(end));
    const isBot=r=>+r[0].slice(1)>people;if(people<places)check(end[0].table.some(r=>isBot(r)&&r[1]>0),'no bot killed anyone '+JSON.stringify(end[0].table));
    await shot([...left][0],'end');
    { // a rematch waits for everyone but those who have quit
      await all(()=>document.getElementById('restartBtn').click());await sleep(1500);if(people>1)await all(()=>document.getElementById('mpReady').click());
      await until('a second match',()=>localMP.isPlaying()&&localMP.scores().us===0);}
    check(!errs.length,'page errors '+errs);
    console.log(`PASS ${game}, ${people} with bots [${list.replace(/\n/g,' | ')}]:${note} result ${JSON.stringify(end[0].table)}, tick p95 ${b.map(x=>x.step?.toFixed(1))} ms, round trips ${b.map(x=>x.rtt?.toFixed(0))}, second match started`);
  }finally{for(const p of pages)await p.context().browser().close().catch(()=>{});for(const a of apps)a.close();await sleep(500);fs.rmSync(dir,{recursive:true,force:true});}
  process.exit(0);
})().catch(e=>{console.log('FAIL '+e.message.slice(0,3000)+' errors '+errs.slice(0,5));process.exit(1);});
