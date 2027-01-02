'use strict';
/* Changes the game in the lobby and after a match, through the real pages and network drivers. Two people open 1v1,
 * the host changes it twice, they play, the host takes them back to the lobby from the ready-up screen, from a
 * match and from the results, a third one joins with the same code, and they start a game for three.
 *   IRONHOLD_MOQ_DRIVER=<driver> node change-game.cjs <chrome or edge> [folder for pictures]
 * Needs playwright-core; set IRONHOLD_THREE as for group-match.cjs.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright-core');
const {createApp,fromRepository}=require('../app.cjs');
const [,,executablePath,pictures]=process.argv,errs=[],said=[],sleep=ms=>new Promise(r=>setTimeout(r,ms)),check=(ok,what)=>{if(!ok)throw Error(what);};
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-change-')),apps=[],pages=[],b=await chromium.launch({headless:true,executablePath,args});
  const picture=(p,name)=>pictures&&p.screenshot({path:path.join(pictures,name+'.png')});
  const until=(p,what,f,x,timeout=40000)=>p.waitForFunction(f,x,{timeout,polling:50}).catch(async()=>{throw Error(`${what} never happened: `+await p.evaluate(()=>typeof localMP==='undefined'?location.href+' '+document.getElementById('panel')?.innerText.slice(0,600):JSON.stringify({...localMP.stats(),lobby:mpLobbyText.textContent})));});
  const inLobby=(who,n,title)=>Promise.all(who.map(p=>until(p,`${n} in ${title}`,([n,t])=>!document.getElementById('lobby').hidden&&lobbyList.querySelectorAll('.in').length===n&&lobbyTitle.textContent.startsWith(t),[n,title])));
  async function load(who){
    await who[0].click('#go');
    await Promise.all(who.map(async p=>{await p.waitForURL(/index\.html\?/,{timeout:40000,waitUntil:'commit'});
      await until(p,'loading',()=>document.readyState==='complete'&&typeof localMP!=='undefined'&&typeof startGame==='function',null,120000);
      await p.evaluate(()=>{const r=renderer.render.bind(renderer);let on=true;renderer.render=(...a)=>on&&r(...a);setTimeout(()=>on=false,300);requestLock=()=>{};startGame();});
      await until(p,'connecting',()=>localMP.stats().connected&&(localMP.isHost||localMP.stats().snapshotTick>0));}));
  }
  async function play(who){
    for(const p of who)await p.click('#mpReady');for(const p of who)await until(p,'the match',()=>localMP.isPlaying());
    for(const p of who)await p.click('#mpReady');
  }
  const home=(who,T=Date.now())=>Promise.all(who.map(p=>p.waitForURL(u=>u.pathname==='/',{timeout:8000}))).then(()=>T);
  try{
    for(let i=0;i<3;i++){apps.push(await createApp({...fromRepository(),three:process.env.IRONHOLD_THREE||null,data:path.join(dir,'p'+i)}));
      const p=await(await b.newContext({viewport:{width:1280,height:720}})).newPage();p.on('pageerror',e=>errs.push(`page ${i+1}: ${e.message}`));await p.goto(apps[i].url);pages.push(p);}
    const [h,g,third]=pages,two=[h,g];await sleep(300);
    await h.check('#pvp');let T=Date.now();await h.click('#hostGo');await until(h,'a code',()=>groupShow.textContent.length>10);said.push(`lobby open after ${Date.now()-T} ms`);
    const code=await h.textContent('#groupShow'),join=async p=>{await p.fill('#code',code);await p.click('#join button');};
    await join(g);await inLobby(two,2,'1v1');await until(h,'start',()=>!go.disabled);
    check(!await h.evaluate(()=>change.open),'the picker is in the way');check(!await g.isVisible('#change'),'a guest can change the game');

    // In the lobby: another game and map, and a mission with its own map and level.
    await h.click('#change summary');await h.check('#teams');await inLobby(two,2,'2v2');
    await h.check('#map-depot');await until(g,'the map',()=>/Freight depot/.test(lobbyGame.textContent)&&mapName.textContent==='Freight depot');await picture(h,'lobby-host');await picture(g,'lobby-guest');
    await h.check('#stealth');await h.selectOption('#level','hard');await until(g,'the mission',()=>/Railhead, hard/.test(lobbyGame.textContent));
    // Each player's own loadout, in the lobby: a gun, an attachment and a grenade.
    await g.click('#pieces [data-slot="0"]');await g.click('[data-key=gun9]');check(await g.evaluate(()=>document.activeElement.dataset.key)==='gun9','the focus was lost');
    await g.click('[data-key=bit1]');await g.click('[data-key=skin4]');await picture(g,'loadout-guest');await g.click('#pieces [data-slot="4"]');await g.click('[data-key=gear1]');await picture(g,'loadout-grenade');await g.keyboard.press('Escape');
    check(!await g.isVisible('#armoury')&&/MP5/.test(await g.textContent('#pieces')),'the loadout is not shown');
    await h.check('#pvp');await inLobby(two,2,'1v1');check(/Freight depot/.test(await g.textContent('#lobbyGame')),'the chosen map was forgotten');

    // From the ready-up screen.
    await load(two);check(await h.textContent('#mpLobby [data-lobby]')==='CHANGE GAME OR MAP'&&await g.textContent('#mpLobby [data-lobby]')==='BACK TO LOBBY','wrong buttons');
    check(await h.evaluate(()=>IronholdMaps.mapOf(new URLSearchParams(location.search).get('room')))==='depot','wrong map');await picture(h,'ready-up');
    check(JSON.stringify(await g.evaluate(()=>[pickedGuns(),WEAPONS[0].kit,WEAPONS[0].skin,pickedGear()]))==='[[9,1,2,3],1,4,1]','the game has another loadout: '+await g.evaluate(()=>JSON.stringify([pickedGuns(),pickedKit(),pickedSkins(),pickedGear()])));
    // And once more from the ready-up screen, which must not disturb the other player, who is ready.
    await h.click('#mpReady');await until(g,'the host being ready',()=>/1 OF 2 READY/.test(mpLobbyText.textContent));await g.click('#lobbyGuns');await g.click('#armoury [data-gun="11"]');await picture(g,'ready-up-loadout');await g.click('#deployBtn');
    await until(g,'the ready-up screen again',()=>getComputedStyle(mpLobby).visibility==='visible'&&/1 OF 2 READY/.test(mpLobbyText.textContent));check(!await h.isVisible('#lobbyGuns'),'the host can change guns after being ready');
    await g.click('#mpReady');for(const p of two)await until(p,'the match',()=>localMP.isPlaying());await sleep(500);
    check(JSON.stringify(await h.evaluate(()=>localMP.world().players.p2.guns))==='[11,1,2,3]','the match has other guns: '+await h.evaluate(()=>JSON.stringify(localMP.world().players.p2.guns)));
    await h.click('#mpReady');await g.click('#mpReady');for(const p of two)await p.evaluate(()=>endGame(false));await until(h,'the results',()=>!endScreen.classList.contains('hide'));await picture(h,'results-two');
    await h.click('#restartBtn');await g.click('#regunBtn');await g.click('#deployBtn');

    T=Date.now();await h.click('#mpLobby [data-lobby]');await until(g,'word of it',()=>/CHANGING THE GAME/.test(mpLobbyText.textContent));await picture(g,'taken-along');
    await home(two);await inLobby(two,2,'1v1');said.push(`from the ready-up screen, both in the lobby after ${Date.now()-T} ms`);
    check(await h.evaluate(()=>change.open),'the picker is closed');check(await h.textContent('#groupShow')===code,'another code');

    // From the middle of a co-op match, which asks first.
    await h.check('#coop');await inLobby(two,2,'Co-op');await until(h,'start',()=>!go.disabled);await load(two);await play(two);await sleep(1000);
    for(const p of two){await p.evaluate(()=>leavePlay());await until(p,'the pause screen',()=>document.getElementById('pause').classList.contains('on'));}
    check(!await g.isVisible('#pause [data-lobby]'),'a guest can end the match');
    await h.click('#pause [data-lobby]');check(/END MATCH/.test(await h.textContent('#pause [data-lobby]')),'did not ask');await picture(h,'pause');await sleep(500);check(new URL(h.url()).pathname!=='/','left at once');
    await h.click('#pause [data-lobby]');await home(two);await inLobby(two,2,'Co-op');

    // The same code still works for one more, in a game with room.
    await h.check('#gungame');await inLobby(two,2,'Gun game');await h.selectOption('#fill','');await join(third);await inLobby(pages,3,'Gun game');
    check(await h.isDisabled('#pvp')&&await h.isDisabled('#coop')&&!await h.isDisabled('#ffa'),'games for two are still offered');await picture(h,'lobby-three');
    await h.check('#ffa');await inLobby(pages,3,'Free-for-all');await until(h,'start',()=>!go.disabled);await load(pages);await play(pages);

    // From the results: a guest goes first and waits, then the host takes the rest.
    for(const p of pages)await p.evaluate(()=>endGame(false));for(const p of pages)await until(p,'the results',()=>!endScreen.classList.contains('hide'));await sleep(1500);await picture(h,'results');
    await third.click('#endScreen [data-lobby]');await third.waitForURL(u=>u.pathname==='/');await until(third,'the wait',()=>/Waiting for Player 1/.test(busyText.textContent));await picture(third,'waiting');
    await h.click('#endScreen [data-lobby]');await home([h,g]);await inLobby(pages,3,'Free-for-all');

    // Leaving for good closes the lobby for everyone.
    await h.click('#lobby .stop');for(const p of [g,third])await until(p,'word of it',()=>/closed the match/.test(error.textContent)&&!idle.hidden);
    for(const p of pages)check(await p.evaluate(()=>!document.getElementById('change').contains(choose)&&![...document.querySelectorAll('#modes input')].some(i=>i.disabled)),'the first page is not as it was');
    check(!errs.length,'page errors');console.log('PASS change game\n  '+said.join('\n  '));
  }catch(e){for(const [i,p] of pages.entries())await picture(p,'failed-'+i);console.log(`FAIL ${e.message.slice(0,2500)}\n  ${said.join('\n  ')} errors ${errs.slice(0,5)}`);process.exitCode=1;}
  finally{await b.close();for(const a of apps)a.close();await sleep(300);fs.rmSync(dir,{recursive:true,force:true});}
  process.exit();
})();
