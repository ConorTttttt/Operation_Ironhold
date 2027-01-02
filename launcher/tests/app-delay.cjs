'use strict';
/* Round trip through two running copies of the app with no game and no graphics:
 * page connection, sidecar, network driver, and back.
 *   node app-delay.cjs <host page> <join page> [seconds]
 */
const [,,H,C,seconds='10']=process.argv,sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function api(base){
  const token=/x-ironhold':'([^']+)/.exec(await(await fetch(base)).text())[1];
  const call=(path,body)=>fetch(base+'api/'+path,{method:body?'POST':'GET',headers:{'x-ironhold':token},body:body&&JSON.stringify(body)}).then(r=>r.json());
  return {call,async until(phase,ok=()=>true){for(let i=0;i<200;i++){const s=await call('state');if(s.phase===phase&&ok(s))return s;if(s.phase==='error')throw Error(s.message);await sleep(100);}throw Error('stuck before '+phase);}};
}
async function link(base,url){
  const q=new URL(url,base).searchParams,u=new URL(q.get('sidecar')||'ws://127.0.0.1:9564/game');
  const me={role:q.get('localmp'),room:q.get('room'),mode:q.get('mode')};
  for(const [k,v] of Object.entries({...me,token:q.get('moqToken')}))u.searchParams.set(k,v);
  const ws=new WebSocket(u,{headers:{origin:base.replace(/\/$/,'')}});
  await new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('no link')),30000);
    ws.addEventListener('message',e=>{if(JSON.parse(e.data).state==='ready'){clearTimeout(t);ok();}});ws.addEventListener('error',()=>no(Error('page connection refused')));});
  return {ws,send:m=>ws.send(JSON.stringify({...m,...me}))};
}
(async()=>{
  const h=await api(H),c=await api(C);
  await h.call('lobby',{game:'pvp'});const code=(await h.until('lobby')).codes[0].code;await c.call('join',{code});await h.until('lobby',s=>s.joined.length===2);await h.call('start',{});
  const [a,b]=[await h.until('ready'),await c.until('ready')],host=await link(H,a.url),join=await link(C,b.url);
  const sent=new Map(),times=[];
  join.ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='ping')join.send({type:'pong',nonce:m.nonce});});
  host.ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='pong'&&sent.has(m.nonce))times.push(performance.now()-sent.get(m.nonce));});
  let id=0;const t=setInterval(()=>{sent.set(++id,performance.now());host.send({type:'ping',nonce:id});},33);
  await sleep(seconds*1000);clearInterval(t);await sleep(1000);
  times.sort((x,y)=>x-y);const p=q=>times[Math.floor(times.length*q)]?.toFixed(1);
  console.log(`round trip median ${p(.5)} ms, p95 ${p(.95)} ms, slowest ${p(.9999)} ms, ${times.length} of ${id} answered`);
  await h.call('stop',{});await c.call('stop',{});process.exit(times.length?0:1);
})().catch(e=>{console.log('FAIL '+e.message);process.exit(1);});
