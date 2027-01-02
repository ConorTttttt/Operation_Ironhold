'use strict';
/* Leaves matches through the real pages and network drivers: first the one who joined, then
 * the host, then someone in the lobby. After each, the same two copies host and join again. With `ffa`,
 * the host of three leaves and the others play on.
 *   IRONHOLD_MOQ_DRIVER=<driver> node leave.cjs <chrome or edge> [pvp|coop|ffa] [folder for pictures]
 * Needs playwright-core; set IRONHOLD_THREE as for group-match.cjs.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright-core');
const {createApp,fromRepository}=require('../app.cjs');
const [,,executablePath,mode='pvp',pictures]=process.argv,group=mode==='ffa',count=group?3:2;
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,what)=>{if(!ok)throw Error(what);},errs=[],said=[];
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-leave-')),apps=[],pages=[];
  const picture=(p,name)=>pictures&&p.screenshot({path:path.join(pictures,`${mode}-${name}.png`)});
  const until=(p,what,f,x,ms=60000)=>p.waitForFunction(f,x,{timeout:ms,polling:50}).catch(async()=>{throw Error(`${what} never happened: `+await p.evaluate(()=>typeof localMP==='undefined'?location.href+document.body.innerText.slice(0,300):JSON.stringify({...localMP.stats(),over:G.over,lobby:mpLobbyText.textContent})));});
  /** pages[0] is the host. */
  async function start([h,...js],{play=true}={}){
    await h.check('#'+mode);await h.click('#hostGo');const box=group?'groupShow':'show';
    await until(h,'a code',id=>document.getElementById(id).textContent.length>10,box);const code=await h.textContent('#'+box);
    for(const p of js){await p.fill('#code',code);await p.click('#join button');if(group)await until(p,'the lobby',()=>!lobby.hidden);}
    if(group){await h.selectOption('#fill','');await until(h,'everyone in',n=>lobbyList.querySelectorAll('.in').length===n&&!go.disabled,count);await sleep(1500);await h.click('#go');}
    const all=[h,...js];
    await Promise.all(all.map(async p=>{await p.waitForURL(/index\.html\?/,{timeout:25000,waitUntil:'commit'});
      await until(p,'loading',()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function');
      await p.evaluate(()=>{const r=renderer.render.bind(renderer);let on=true;renderer.render=(...a)=>on&&r(...a);setTimeout(()=>on=false,300);startGame();});}));
    for(const p of all)await until(p,'connecting',()=>localMP.stats().connected&&(localMP.isHost||localMP.stats().snapshotTick>0));
    if(!play)return;
    for(const p of all)await p.click('#mpReady');
    for(const p of all)await until(p,'the match',()=>localMP.isPlaying());
    for(const p of all)await p.click('#mpReady');
    await sleep(1000);for(const p of all)await p.evaluate(()=>leavePlay());
    for(const p of all)await until(p,'the pause screen',()=>document.getElementById('pause').classList.contains('on'));
  }
  async function leave(p,where){
    await p.click(where+' [data-menu]');const T=Date.now();
    await p.waitForURL(u=>u.pathname==='/',{timeout:5000});await p.waitForFunction(()=>!idle.hidden);return T;
  }
  try{
    for(let i=0;i<count;i++){
      apps.push(await createApp({...fromRepository(),three:process.env.IRONHOLD_THREE||null,data:path.join(dir,'p'+i)}));
      const b=await chromium.launch({headless:true,executablePath,args}),p=await(await b.newContext({viewport:{width:1280,height:720}})).newPage();
      p.on('pageerror',e=>errs.push(`page ${i+1}: ${e.message}`));await p.goto(apps[i].url);pages.push(p);
    }
    await sleep(500);
    if(group){
      await start(pages);
      const host=(await pages[0].evaluate(()=>localMP.hostId)),gone=pages[+host.slice(1)-1],rest=pages.filter(p=>p!==gone);
      await rest[0].evaluate(()=>{window.__feed=[];const note=feedNote;feedNote=t=>{__feed.push(t);note(t);};});
      const T=await leave(gone,'#pause');
      for(const p of rest)await until(p,'a new host',id=>localMP.hostId!==id&&localMP.stats().connected&&localMP.isPlaying(),host,15000);
      said.push(`host left, the others were playing under ${await rest[0].evaluate(()=>localMP.hostId)} after ${Date.now()-T} ms, told "${(await rest[0].evaluate(()=>__feed)).join(', ')}"`);
      check(new Set(await Promise.all(rest.map(p=>p.evaluate(()=>localMP.hostId)))).size===1,'two hosts');
      const t=await rest[0].evaluate(()=>G.time);await sleep(1500);check(await rest[0].evaluate(()=>G.time)<t-.5,'the match stands still');
      const U=await leave(rest[0],'#pause');await until(rest[1],'the end',()=>G.over,null,10000);said.push(`second one left, the last one's match ended ${Date.now()-U} ms later`);
    }else for(const [who,turn] of [['joined',0],['host',1]]){
      const order=turn?[pages[1],pages[0]]:pages;await start(order); // the second time the other copy hosts
      const [gone,stays]=who==='host'?order:[order[1],order[0]];if(!turn)await picture(gone,'pause');
      const T=await leave(gone,'#pause');await until(stays,'the end',()=>G.over,null,8000);
      await until(stays,'the results',()=>!endScreen.classList.contains('hide'),null,8000);
      said.push(`${who} left, the other saw "${await stays.textContent('#endTag')}" ${Date.now()-T} ms later`);check(/LEFT/.test(await stays.textContent('#endTag')),'not told who ended it');
      if(!turn)await picture(stays,'end');
      await stays.click('#restartBtn');await until(stays,'word in the lobby',()=>/LEFT/.test(mpLobbyText.textContent)&&mpReady.disabled);await picture(stays,'lobby');
      await leave(stays,'#mpLobby');
    }
    if(!group){ // and before the match has begun
      await start(pages,{play:false});await picture(pages[0],'lobby-before');await leave(pages[1],'#mpLobby');
      await until(pages[0],'word in the lobby',()=>/LEFT/.test(mpLobbyText.textContent),null,8000);await leave(pages[0],'#mpLobby');said.push('left the lobby');
      // and while waiting for someone whose game crashed
      await start(pages);await pages[0].evaluate(()=>resumePlay());await pages[1].context().browser().close();
      await until(pages[0],'the wait',()=>/CONNECTION LOST/.test(mpLife.textContent)&&!localMP.isPlaying(),null,8000);await pages[0].evaluate(()=>leavePlay());await picture(pages[0],'waiting');
      await leave(pages[0],'#pause');said.push('left while waiting for someone to reconnect');
    }
    check(!errs.length,'page errors '+errs);console.log(`PASS ${mode}\n  ${said.join('\n  ')}`);
  }catch(e){for(const [i,p] of pages.entries())await picture(p,'failed-'+i);throw e;}
  finally{for(const p of pages)await p.context().browser().close().catch(()=>{});for(const a of apps)a.close();await sleep(300);fs.rmSync(dir,{recursive:true,force:true});}
  process.exit(0);
})().catch(e=>{console.log('FAIL '+mode+' '+e.message.slice(0,3000)+'\n  '+said.join('\n  ')+' errors '+errs.slice(0,5));process.exit(1);});
