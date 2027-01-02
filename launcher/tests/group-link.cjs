'use strict';
/* Three, four or eight copies of the app on this PC, with real network drivers and no browser:
 * one lobby, one match of the host's real rules, and one player who drops out.
 *   IRONHOLD_MOQ_DRIVER=<driver> node group-link.cjs [teams|ffa|charge] [seconds]
 */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp,fromRepository}=require('../app.cjs'),{GAME}=require('../files.cjs');
const {HostMatch}=require(path.join(__dirname,'../..',GAME,'multiplayer/host-match.js'));
const [,,game='teams',seconds='8']=process.argv,count={teams:4,charge:8}[game]||3,sleep=ms=>new Promise(r=>setTimeout(r,ms));
const check=(ok,what)=>{if(!ok)throw Error(what);};
async function api(app){
  const base=app.url,token=/x-ironhold':'([^']+)/.exec(await(await fetch(base)).text())[1];
  return {base,call:(p,body)=>fetch(base+'api/'+p,{method:body?'POST':'GET',headers:{'x-ironhold':token},body:body&&JSON.stringify(body)}).then(r=>r.json()),
    async until(f,what){for(let i=0;i<300;i++){const s=app.state();if(f(s))return s;if(s.phase==='error')throw Error(s.message);await sleep(100);}throw Error('never happened: '+what+' '+JSON.stringify(app.state()));}};
}
async function link(base,url,links){
  const q=new URL(url,base).searchParams,u=new URL(q.get('sidecar')||'ws://127.0.0.1:9564/game');
  const me={role:q.get('localmp'),room:q.get('room'),mode:q.get('mode')},l={q,got:()=>{},lost:[]};
  for(const [k,v] of Object.entries({...me,token:q.get('moqToken')}))u.searchParams.set(k,v);
  const ws=l.ws=new WebSocket(u,{headers:{origin:base.replace(/\/$/,'')}}),ready=new Set();
  ws.addEventListener('message',e=>{const at=e.data.indexOf('{'),from=e.data.slice(0,at),m=JSON.parse(e.data.slice(at));
    if(m.kind){if(m.state==='ready')ready.add(from);else l.lost.push(from);}else if(m.type!=='peer')l.got(m,from);});
  l.send=(m,to='p1')=>ws.send(to+JSON.stringify({...m,...me}));
  for(let i=0;i<450&&ready.size<links;i++)await sleep(100);
  check(ready.size===links,`only ${ready.size} of ${links} links came up`);return l;
}
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-group-')),apps=[];
  try{
    for(let i=0;i<count;i++)apps.push(await createApp({...fromRepository(),three:null,data:path.join(dir,'p'+i)}));
    const [h,...js]=await Promise.all(apps.map(api));
    await h.call('lobby',{game});const {codes}=await h.until(s=>s.phase==='lobby','the lobby');
    for(const [i,j] of js.entries()){await j.call('join',{code:codes[0].code});await j.until(s=>s.phase==='lobby'&&s.you==='p'+(i+2),'joining');}
    if(game==='teams'){await h.call('partner',{id:'p2'});await js[2].until(s=>s.teams.p2===0,'the teams');}
    await h.until(s=>s.set,'everyone being ready to connect');await h.call('start',{});
    const urls=[];for(const a of [h,...js])urls.push((await a.until(s=>s.phase==='ready','the match')).url);
    const T=Date.now(),[host,...joins]=await Promise.all(urls.map((u,i)=>link([h,...js][i].base,u,count-1)));
    const linked=Date.now()-T,ids=urls.map((_,i)=>'p'+(i+1)),t=host.q.get('teams');
    joins.forEach((j,i)=>check(j.q.get('you')===ids[i+1]&&j.q.get('teams')===t&&j.q.get('players')===String(count),'wrong place in the match'));
    const teams=t&&Object.fromEntries(ids.map((id,i)=>[id,+t[i]]));check(!teams||t===(count===8?'00110101':'0011'),'wrong teams');
    const flat={move:(p,dx,dz)=>({x:p.x+dx,y:p.y,z:p.z+dz}),ground:()=>0};
    const guns=new Function('return '+fs.readFileSync(path.join(__dirname,'../..',GAME,'index.html'),'utf8').match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
    const m=new HostMatch({mode:'pvp',ids,teams,env:flat,weapons:guns,worldRayDistance:()=>Infinity,send:(type,p,to)=>{if(host.ws.readyState===1)host.send({type,...p},to);}});
    m.reset({matchId:'match1',matchRevision:1});host.got=(x,from)=>m.receive(x,performance.now(),from);
    const got=joins.map((j,i)=>{const g={you:null,snaps:0,wrong:0,last:null};let seq=0;
      j.got=x=>{if(x.type==='ack'){if(!g.you)j.send({type:'ready',matchId:x.matchId,revision:x.matchRevision});g.you=x.you;}
        if(x.type==='ping')j.send({type:'pong',nonce:x.nonce});
        if(x.type==='snapshot'){g.snaps++;g.last=x.snapshot;}};
      // Everyone turns their own way, so the host can tell a mix-up.
      j.send({type:'hello'});j.timer=setInterval(()=>j.send({type:'input',matchId:'match1',input:{seq:++seq,forward:0,strafe:0,yaw:(i+1)*.4,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0}}),17);return g;});
    m.setReady();let was=performance.now(),owed=0;
    const loop=setInterval(()=>{const now=performance.now();owed+=now-was;m.service(now,now-was);was=now;for(;owed>=1000/60;owed-=1000/60)m.tick({seq:0,forward:0,strafe:0,yaw:1,pitch:0,sprint:false,crouch:false,jump:false,reload:false,weapon:0,ads:false});},5);
    for(let i=0;i<100&&m.core.state!=='playing';i++)await sleep(100);check(m.core.state==='playing','the match did not start: '+m.core.state);
    await sleep(1000);const from=got.map(g=>g.snaps);await sleep(seconds*1000);
    const rate=got.map((g,i)=>Math.round((g.snaps-from[i])/seconds)),rtt=ids.slice(1).map(id=>+m.peers[id].rtt.toFixed(1));
    got.forEach((g,i)=>{check(g.you===ids[i+1],'told the wrong player');check(g.last.ackSeq>0&&Math.abs(m.core.players[ids[i+1]].yaw-(i+1)*.4)<1e-6,'inputs mixed up');});
    // The last player quits. Everyone else plays on.
    clearInterval(joins.at(-1).timer);await js.at(-1).call('stop',{});await sleep(5000);
    const left=got.slice(0,-1).map(g=>g.snaps);await sleep(1000);
    check(m.core.state==='playing'&&got[0].last.away?.includes(ids.at(-1)),'the match did not go on');
    check(got.slice(0,-1).every((g,i)=>g.snaps-left[i]>40),'updates stopped for the others');
    clearInterval(loop);console.log(`PASS ${game}: links up in ${linked} ms, updates a second ${rate}, round trips ${rtt} ms, played on after ${ids.at(-1)} left`);
  }finally{for(const a of apps)a.close();await sleep(500);fs.rmSync(dir,{recursive:true,force:true});}
  process.exit(0);
})().catch(e=>{console.log('FAIL '+(e.stack||e));process.exit(1);});
