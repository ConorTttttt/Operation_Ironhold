'use strict';
/* Points, the end screen and the XP that is kept, in real pages from the app:
 * a practice free-for-all played to its end by an automatic player, the soldier mission, Plant the charge alone,
 * and the start page afterwards, from a second app at another address and in an empty browser.
 *   node xp.cjs <chrome or edge> [pictures folder]
 * Needs playwright-core, but no network driver. Set IRONHOLD_THREE to a copy of three.min.js without internet access.
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright-core'),{createApp}=require('../app.cjs'),{GAME}=require('../files.cjs');
const game=path.resolve(__dirname,'../..',GAME),[,,executablePath,pictures]=process.argv;
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server','--no-sandbox'];
const check=(ok,what)=>{if(!ok)throw Error(what);},PLAY={
  ffa:'localmp=host&transport=bot&mode=pvp&players=4&you=p1&order=p1&bots=234&bot=easy&room=xp1&menu=1',
  mission:'map=yard&menu=1',
  charge:'localmp=host&transport=bot&mode=pvp&rules=charge&players=4&you=p1&order=p1&bots=234&teams=0011&bot=easy&room=xp2&worker=0&menu=1'};
async function play(b,app,kind){
  const p=await(await b.newContext({viewport:{width:1366,height:650}})).newPage(),errs=[];p.on('pageerror',e=>errs.length<3&&errs.push(e.stack.slice(0,400)));
  const shot=async n=>{if(pictures)await p.screenshot({path:path.join(pictures,`${kind}-${n}.png`)});};
  await p.goto(`${app.url}index.html?graphics=low&${PLAY[kind]}`,{timeout:90000});
  await p.waitForFunction(()=>typeof warmed!=='undefined'&&warmed,null,{timeout:90000,polling:300});
  await p.evaluate(()=>{requestLock=()=>{};const r=renderer.render.bind(renderer);window.__draw=false;renderer.render=(...a)=>__draw&&r(...a);
    window.__pops=[];new MutationObserver(()=>__pops.push(document.getElementById('points').innerText.replace(/\n/g,' | '))).observe(document.getElementById('points'),{childList:true});startGame();
    setInterval(()=>{if(!G.over&&G.started&&(!localMP||localMP.isPlaying())){G.running=true;G.paused=false;UI.pause.classList.remove('on');}},50);});
  await p.waitForFunction(()=>localMP?localMP.isPlaying():G.running,null,{timeout:30000,polling:100});
  if(kind==='ffa')await p.evaluate(()=>{const ray=new THREE.Raycaster();let n=0,seen=null; // walks about and shoots whoever it sees
    setInterval(()=>{n++;const c=camera.position;seen=null;let best=1e9;for(const o of localMP.others)if(o.avatar.visible){const t=o.avatar.position.clone();t.y+=1.1;const d=t.sub(c),l=d.length();ray.set(c,d.divideScalar(l));ray.far=l-.3;if(l<best&&!ray.intersectObjects(worldSolid,false).length){best=l;seen=o;}}
      keys.KeyW=true;if(!seen&&(Math.hypot(player.vel.x,player.vel.z)<1||n%25===0))player.yaw+=1.3+Math.random()*2;},100);
    setInterval(()=>{if(G.over)return;if(!WEAPONS[player.weapon].mag)startReload();
      if(seen?.avatar.visible){const e=camera.position,q=seen.avatar.position,dx=q.x-e.x,dy=q.y+1.5-e.y,dz=q.z-e.z;player.yaw=Math.atan2(-dx,-dz);player.pitch=Math.atan2(dy,Math.hypot(dx,dz));player.triggerHeld=true;player.triggerReleased=true;}else player.triggerHeld=false;},16);});
  else if(kind==='mission')await p.evaluate(()=>{const fall=i=>{const d=enemies[i].obj.position.clone().sub(camera.position).normalize();killEnemy(enemies[i],i%3===0,d,undefined,'m4');};
    // Stands near the first one and looks at him for a moment, as a body can't fall before any soldier has been drawn.
    const at=enemies[0].obj.position;player.pos.set(at.x,0,at.z+4);player.yaw=0;player.hp=1e6;
    let n=0,i=0;(function frame(){if(++n>30&&n%12===0)fall(i++);if(i<10)requestAnimationFrame(frame);})();});
  else await p.evaluate(()=>{const c=localMP.core(),s=c.play;c.play.atk=0;for(const id of ['p2','p3','p4'])delete c.players[id].shield;
    Object.assign(c.players.p1,{x:s.sites[0][0],y:0,z:s.sites[0][1]});keys.KeyF=true;});
  if(kind==='charge'){ // plants for real, loses the teammate, and wins the round that ends the match
    await p.evaluate(()=>{const c=localMP.core();setInterval(()=>{Object.assign(c.players.p1,{hp:1e5,most:1e5});for(const id of ['p2','p3','p4'])delete c.players[id].shield;if(c.play.ph==='fight'&&c.play.atk===0){c.using=(f=>id=>id==='p1'||f(id))(Object.getPrototypeOf(c).using.bind(c));}},50);});
    await p.waitForFunction(()=>localMP.core().play.ph==='set',null,{timeout:20000,polling:50});await p.waitForTimeout(500);
    await p.evaluate(()=>{const c=localMP.core();c.play.won=[3,0];c.damage('p2',400,'p3');});await p.waitForTimeout(600);
    await p.evaluate(()=>{const c=localMP.core();c.damage('p3',400,'p1');c.damage('p4',400,'p1');});
  }
  if(pictures&&kind==='ffa'){await p.waitForFunction(()=>document.getElementById('points').classList.contains('on'),null,{timeout:120000,polling:30});await p.evaluate(()=>{window.__draw=true;});
    await p.waitForTimeout(700);await p.waitForFunction(()=>G.over||document.getElementById('points').classList.contains('on')&&!player.dead,null,{timeout:120000,polling:30});await shot('points');await p.evaluate(()=>{window.__draw=false;});}
  await p.waitForFunction(()=>G.over&&!UI.endScreen.classList.contains('hide'),null,{timeout:240000,polling:100});
  await p.waitForTimeout(900);await shot('filling');await p.waitForTimeout(4200);await p.evaluate(()=>{window.__draw=true;});await p.waitForTimeout(500);await shot('end');
  const end=await p.evaluate(()=>{const fits=document.getElementById('endScreen');return {rows:[...document.querySelectorAll('#xp tbody tr')].map(tr=>tr.innerText.replace(/\t/g,' ')),total:points.tally.total,sum:document.querySelector('#xp h2 span').textContent,big:document.querySelector('#xpTotal b').textContent,
    level:document.getElementById('level').innerText.replace(/\n/g,' '),up:document.getElementById('levelUp').textContent,awards:document.getElementById('awards').innerText.replace(/\n/g,' '),xp:points.progress.xp,scrolls:fits.scrollHeight-fits.clientHeight,pops:[...new Set(window.__pops)].slice(-8),
    add:points.tally.breakdown().reduce((n,r)=>n+r.points,0)};});
  if(kind==='charge')check(['planted','won','alone','Victory'].every(w=>end.rows.some(r=>r.toLowerCase().includes(w.toLowerCase()))),'something is missing: '+end.rows);
  check(end.add===end.total&&end.sum==='+'+end.total.toLocaleString('en-US')&&end.big===end.xp.toLocaleString('en-US'),'the lines do not add up: '+JSON.stringify(end));
  await p.evaluate(()=>{restart();});await p.waitForTimeout(600);check(await p.evaluate(()=>points.tally.total===0),'a rematch starts with points');
  check(!errs.length,'page errors '+errs);console.log('PASS',kind,JSON.stringify(end));await p.close();return end;
}
async function startPage(app,b){
  const p=await(await b.newContext({viewport:{width:1366,height:768}})).newPage();await p.goto(app.url);await p.waitForSelector('#career:not([hidden])',{timeout:10000});
  if(pictures)await p.screenshot({path:path.join(pictures,'start.png')});return (await p.innerText('#career')).replace(/\n/g,' ');
}
(async()=>{
  const data=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-xp-')),driver=path.join(data,'no-driver');fs.writeFileSync(driver,'');
  const start=build=>createApp({game,driver,build,data,three:process.env.IRONHOLD_THREE||null}),app=await start('one'),b=await chromium.launch({headless:true,executablePath,args});let bad=0;
  try{
    const ends=await Promise.all((process.env.ONLY||'mission,ffa,charge').split(',').map(kind=>play(b,app,kind))),xp=ends.reduce((n,e)=>n+e.total,0);
    const next=await start('two');check(next.url!==app.url,'the same address');console.log('PASS start page in an empty browser, at another address:',await startPage(next,b));
    check(JSON.parse(fs.readFileSync(path.join(data,'progress.json'))).xp===xp,'the file has something else');next.close();
  }catch(e){bad=1;console.log('FAIL',e.message.slice(0,1500));}
  await b.close();app.close();setTimeout(()=>{fs.rmSync(data,{recursive:true,force:true});process.exit(bad);},300);
})();
