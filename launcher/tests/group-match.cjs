'use strict';
/* Plays a whole match of three or four through the real pages: lobby, network
 * drivers, shooting, one player who loses contact and comes back, and the end screen.
 *   IRONHOLD_MOQ_DRIVER=<driver> node group-match.cjs <chrome or edge> [teams|ffa|gungame] [pictures folder]
 * Needs playwright-core. Set IRONHOLD_THREE to a copy of three.min.js without internet access.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright-core');
const {createApp,fromRepository}=require('../app.cjs');
const [,,executablePath,game='teams',pictures]=process.argv,count=game==='teams'?4:+(process.env.PLAYERS||3);
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,what)=>{if(!ok)throw Error(what);},errs=[];
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-match-')),apps=[],pages=[];
  try{
    for(let i=0;i<count;i++){
      apps.push(await createApp({...fromRepository(),three:process.env.IRONHOLD_THREE||null,data:path.join(dir,'p'+i)}));
      const b=await chromium.launch({headless:true,executablePath,args}),p=await(await b.newContext({viewport:{width:960,height:540}})).newPage();
      p.on('pageerror',e=>errs.push(`page ${i+1}: ${e.message}`));await p.goto(apps[i].url);pages.push(p);
    }
    const [h,...js]=pages,all=(f,x)=>Promise.all(pages.map(p=>p.evaluate(f,x)));
    const until=(what,f,ms=90000)=>Promise.all(pages.map(p=>p.waitForFunction(f,null,{timeout:ms,polling:100}).catch(async()=>{
      throw Error(`${what} never happened: ${JSON.stringify(await all(()=>typeof localMP==='undefined'?location.href:{...localMP.stats(),text:document.getElementById('mpLobbyText').textContent}))}`);})));
    await sleep(500);await h.check('#'+game);await h.click('#hostGo');await h.waitForFunction(()=>groupShow.textContent.length>10);
    const code=await h.textContent('#groupShow');
    for(const p of js){await p.fill('#code',code);await p.click('#join button');await p.waitForFunction(()=>!lobby.hidden);}
    await h.selectOption('#fill','');await h.waitForFunction(n=>lobbyList.querySelectorAll('.in').length===n,count);await h.click('#go');
    for(const p of pages)await p.waitForURL(/index\.html\?/,{timeout:25000,waitUntil:'commit'});
    await until('loading',()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function');
    // Drawing without a graphics card is slow, so only pictures are drawn.
    await all(()=>{const r=renderer.render.bind(renderer);window.__draw=true;renderer.render=(...a)=>__draw&&r(...a);setTimeout(()=>__draw=false,300);startGame();});
    await until('connecting',()=>localMP.stats().connected&&(localMP.isHost||localMP.stats().snapshotTick>0));
    await all(()=>document.getElementById('mpReady').click());await until('the countdown',()=>localMP.isPlaying());
    await all(()=>{
      requestLock=()=>{};document.getElementById('mpReady').click();setInterval(()=>{if(!G.over){G.running=true;G.paused=false;}},50);
      // Walk about, and shoot at whoever is in plain view.
      const ray=new THREE.Raycaster();let n=0,seen=null;window.__saw=new Set();window.__guns=[];
      setInterval(()=>{n++;const c=camera.position;seen=null;let best=1e9;
        for(const o of localMP.others)if(!o.friend&&o.avatar.visible){const t=o.avatar.position.clone();t.y+=1.1;const d=t.sub(c),l=d.length();ray.set(c,d.divideScalar(l));ray.far=l-.3;
          if(l<best&&!ray.intersectObjects(worldSolid,false).length){best=l;seen=o;__saw.add(o.id);}}
        if(localMP.gunGame&&localMP.isPlaying()){const g=player.blade?'knife':WEAPONS[player.weapon].id;if(__guns.at(-1)!==g)__guns.push(g);}
        keys.KeyW=true;keys.KeyD=!!seen&&n%8<4;keys.KeyA=!!seen&&n%8>=4;if(!seen&&(Math.hypot(player.vel.x,player.vel.z)<1||n%25===0))player.yaw+=1.3+Math.random()*2;},100);
      setInterval(()=>{const w=WEAPONS[player.weapon];if(!w.mag)startReload();
        if(seen?.avatar.visible){const e=camera.position,p=seen.avatar.position,dx=p.x-e.x,dy=p.y+1.1-e.y,dz=p.z-e.z;player.yaw=Math.atan2(-dx,-dz);player.pitch=Math.atan2(dy,Math.hypot(dx,dz));player.triggerHeld=w.mag>0;player.triggerReleased=true;}
        else player.triggerHeld=false;},8);
    });
    const shot=async(p,name)=>{if(pictures){await p.evaluate(()=>{__draw=true;});await sleep(1500);await p.screenshot({path:path.join(pictures,`${game}-${name}.png`)});await p.evaluate(()=>{__draw=false;});}};
    await sleep(8000);
    const look=()=>all(()=>{const s=localMP.stats();return {tick:s.hostTick??s.snapshotTick,rtt:Math.round((s.rttMs||0)*10)/10,frame:s.frameP95Ms,scores:localMP.scores(),table:localMP.standings()};});
    for(let i=0;i<60;i++){if((await h.evaluate(()=>localMP.others.filter(o=>o.avatar.visible).length))>=2)break;await sleep(250);}
    await shot(h,'host');await shot(js[0],'player2');
    // One player's PC goes quiet for a while.
    const last='p'+count,quiet=js.at(-1);
    await quiet.evaluate(()=>{window.__send=WebSocket.prototype.send;WebSocket.prototype.send=()=>{};});await sleep(5000);
    const during=await look(),feed=await h.evaluate(()=>UI.feed.innerText);
    check(!await h.evaluate(id=>localMP.others.find(o=>o.id===id).avatar.visible,last),'the missing player is still drawn');
    await quiet.evaluate(()=>{WebSocket.prototype.send=__send;});
    await h.waitForFunction(()=>UI.feed.innerText.includes('IS BACK'),null,{timeout:8000,polling:50}).catch(()=>{throw Error('the player did not come back');});
    const after=await look();check(after[0].tick>during[0].tick,'the match stopped');
    await until("the end",()=>G.over,game==="gungame"?400000:240000);await sleep(500);const end=await look();
    for(const [i,p] of pages.entries())if(i<2||i===count-1)await shot(p,'end'+(i+1));
    if(game==='gungame'){ // everyone held the guns of the ladder in turn, and had one more for each kill
      const held=await all(()=>({guns:__guns,kills:localMP.standings().find(p=>p.name==='YOU').kills,ladder:[...IronholdDuo.RULES.gungame.ladder.map(n=>GUNS[n].id),'knife']}));
      for(const [i,{guns,kills,ladder}] of held.entries())check(guns.every((g,n)=>ladder.indexOf(g)>=n&&(!n||ladder.indexOf(g)>ladder.indexOf(guns[n-1])))&&ladder.indexOf(guns.at(-1))>=kills-1,`player ${i+1} held ${guns} with ${kills} kills`);
      console.log('guns held: '+held.map(h=>h.guns.join(' ')).join(' | '));
    }
    // Everyone must agree on the result.
    const plain=e=>JSON.stringify(e.table.map((r,_,a)=>[r.id,r.kills,r.deaths]).sort());
    check(end.every(e=>plain(e)===plain(end[0])),'different results: '+end.map(plain).join(' '));
    const titles=await all(()=>document.getElementById('endTitle').textContent),saw=await all(()=>[...__saw]);
    check(end[0].table.some(r=>r.kills>0),'nobody was killed');check(!errs.length,'page errors '+errs);
    console.log(`PASS ${game} ${plain(end[0])} titles ${titles} saw ${JSON.stringify(saw)} round trips ${after.map(a=>a.rtt)} news "${feed.replace(/\n/g,' / ')}"`);
    // And again, from the end screen.
    await all(()=>{document.getElementById('restartBtn').click();});await sleep(1500);await all(()=>document.getElementById('mpReady').click());
    await until('a second match',()=>localMP.isPlaying()&&localMP.scores().us===0);console.log('PASS second match started');
  }finally{for(const p of pages)await p.context().browser().close().catch(()=>{});for(const a of apps)a.close();await sleep(500);fs.rmSync(dir,{recursive:true,force:true});}
  process.exit(0);
})().catch(e=>{console.log('FAIL '+e.message.slice(0,3000)+' errors '+errs.slice(0,5));process.exit(1);});
