'use strict';
/* Who is ready, as everyone sees it on the ready-up screen, through the real pages and network drivers.
 *   IRONHOLD_MOQ_DRIVER=<driver> node ready.cjs <chrome or edge> [pvp|ffa|charge] [people, 2 to 8] [easy|regular|hard: bots in empty places] [folder for pictures]
 * In a match of three or more without bots the last one leaves, and the others start without them.
 * Needs playwright-core; set IRONHOLD_THREE as for group-match.cjs.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright-core');
const {createApp,fromRepository}=require('../app.cjs');
const [,,executablePath,game='ffa',n='3',skill='',pictures]=process.argv,count=+n,pair=game==='pvp';
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),errs=[],said=[];
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-ready-')),apps=[],pages=[];
  const b=await chromium.launch({headless:true,executablePath,args});
  const picture=(p,name)=>pictures&&p.screenshot({path:path.join(pictures,`${game}-${n}-${name}.png`)});
  const seen=p=>p.evaluate(()=>({text:mpLobbyText.textContent,list:Object.fromEntries([...mpRoster.querySelectorAll('li')].map(l=>[l.dataset.id,l.querySelector('i').textContent]))}));
  /** Everyone in `who` sees these words beside these players, and this in the line above. */
  async function shows(what,who,want,text){
    const from=Date.now();
    await Promise.all(who.map(p=>p.waitForFunction(([want,text])=>mpLobbyText.textContent.includes(text)&&Object.entries(want).every(([id,w])=>mpRoster.querySelector(`[data-id=${id}] i`)?.textContent===w),[want,text],{timeout:20000,polling:30})
      .catch(async()=>{throw Error(`${what} never showed: ${JSON.stringify(await seen(p))}`);})));
    said.push(`${what}: "${(await seen(who[0])).text}" after ${Date.now()-from} ms`);
  }
  try{
    for(let i=0;i<count;i++){
      apps.push(await createApp({...fromRepository(),three:process.env.IRONHOLD_THREE||null,data:path.join(dir,'p'+i)}));
      const p=await(await b.newContext({viewport:{width:1280,height:720}})).newPage();p.on('pageerror',e=>errs.push(`page ${i+1}: ${e.message}`));
      await p.goto(apps[i].url);pages.push(p);
    }
    const [h,...js]=pages,box=pair?'show':'groupShow';
    await sleep(500);await h.check('#'+game);await h.click('#hostGo');await h.waitForFunction(id=>document.getElementById(id).textContent.length>10,box);
    const code=await h.textContent('#'+box);if(!pair&&await h.isVisible('#fill'))await h.selectOption('#fill',skill);
    for(const p of js){await p.fill('#code',code);await p.click('#join button');if(!pair)await p.waitForFunction(()=>!lobby.hidden);}
    if(!pair){await h.waitForFunction(k=>lobbyList.querySelectorAll('.in').length===k&&!go.disabled,count);await picture(h,'page');await h.click('#go');}
    await Promise.all(pages.map(async p=>{await p.waitForURL(/index\.html\?/,{timeout:40000,waitUntil:'commit'});
      await p.waitForFunction(()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function',null,{timeout:120000});
      await p.evaluate(()=>{const r=renderer.render.bind(renderer);let on=true;renderer.render=(...a)=>on&&r(...a);setTimeout(()=>on=false,300);requestLock=()=>{};startGame();});}));
    const ids=pages.map((_,i)=>'p'+(i+1)),all=(list,word)=>Object.fromEntries(list.map(id=>[id,word])),last=ids.at(-1);
    await shows('nobody ready',pages,all(ids,'NOT READY'),`0 OF ${count} READY`);
    await js[0].click('#mpReady');await shows('one ready',pages,{...all(ids,'NOT READY'),p2:'READY'},`1 OF ${count} READY`);
    for(const p of pages)if(p!==js[0]&&p!==pages.at(-1)&&(count>2||p!==h))await p.click('#mpReady');
    if(count>2){await shows('all but one ready',pages,{...all(ids,'READY'),[last]:'NOT READY'},`${count-1} OF ${count} READY`);
      const text=(await seen(h)).text;if(!text.startsWith('WAITING FOR PLAYER '+count+' '))throw Error('not told who: '+text);await picture(h,'waiting');}
    const leaving=count>2&&!skill,stay=leaving?pages.slice(0,-1):pages;
    if(leaving)await pages.at(-1).click('#mpLobby [data-menu]');else await(count>2?pages.at(-1):h).click('#mpReady');
    await shows(leaving?'the last one left':'everyone ready',stay,{...all(ids,'READY'),...(leaving&&{[last]:'LEFT'})},'MATCH BEGINS');
    for(const p of stay)await p.waitForFunction(()=>localMP.isPlaying()&&mpReady.textContent==='ENTER MATCH'&&!mpRoster.children.length,null,{timeout:20000});
    if(errs.length)throw Error('page errors');
    console.log(`PASS ${game}, ${n} people${skill?' and bots':''}\n  ${said.join('\n  ')}`);
  }catch(e){for(const [i,p] of pages.entries())await picture(p,'failed-'+i);console.log(`FAIL ${game} ${e.message.slice(0,2000)}\n  ${said.join('\n  ')} errors ${errs.slice(0,5)}`);process.exitCode=1;}
  finally{await b.close();for(const a of apps)a.close();await sleep(300);fs.rmSync(dir,{recursive:true,force:true});}
  process.exit();
})();
