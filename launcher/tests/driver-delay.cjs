'use strict';
/* How long a packet takes through two real network drivers on this PC, with no
 * browser involved: node driver-delay.cjs <driver> [seconds]
 */
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const [,,driver,seconds='8']=process.argv;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-delay-')),id=['',''],roles=['host','client'];
const conf=i=>{const f=path.join(dir,roles[i]+'.json');fs.writeFileSync(f,JSON.stringify({role:roles[i],room:'delay',mode:'pvp',session_id:'delay1',
  local_agent:'ironhold_'+roles[i],peer_agent:'ironhold_'+roles[1-i],peer_endpoint_id:id[1-i]||'PENDING',peer_ip:`127.0.0.1:${47600+1-i}`,bind_ip:`127.0.0.1:${47600+i}`,
  key_file:path.join(dir,roles[i]+'.key'),content_sha256:'f'.repeat(64),expires_unix:Math.floor(Date.now()/1000)+600}),{mode:0o600});return {...process.env,IRONHOLD_MOQ_CONFIG:f};};
for(const i of [0,1])fs.writeFileSync(path.join(dir,roles[i]+'.key'),crypto.randomBytes(32),{mode:0o600});
for(const i of [0,1])id[i]=cp.execFileSync(driver,['identity'],{env:conf(i),encoding:'utf8'}).trim();
const got={snapshot:[],input:[]};let ready=0;
const kids=[0,1].map(i=>{const k=cp.spawn(driver,[],{env:conf(i),stdio:['pipe','pipe','ignore']});let buf='';
  k.stdout.on('data',d=>{const now=performance.now();buf+=d;let n;while((n=buf.indexOf('\n'))>=0){const m=JSON.parse(buf.slice(0,n));buf=buf.slice(n+1);
    if(m.kind==='ready'&&++ready===2)setTimeout(play,1000);
    if(m.kind==='received'){const v=JSON.parse(m.packet.payload);got[v.type].push(now-v.at);}}});return k;});
function play(){
  const send=(i,type)=>kids[i].stdin.write(JSON.stringify({kind:'publish',packet:{version:2,game:'operation-ironhold',room:'delay',mode:'pvp',role:roles[i],session_id:'delay1',
    track:`operation-ironhold/v2/delay/pvp/${roles[i]}/${type}s`,payload:JSON.stringify({type,room:'delay',mode:'pvp',role:roles[i],at:performance.now()})}})+'\n');
  let sent=0;const t=setInterval(()=>{send(0,'snapshot');send(1,'input');sent++;},17);
  setTimeout(()=>{clearInterval(t);setTimeout(()=>{
    const r=a=>{a.sort((x,y)=>x-y);const q=p=>a.length?a[Math.floor(a.length*p)].toFixed(1):'none';return `median ${q(.5)} ms, p95 ${q(.95)} ms, received ${a.length}`;};
    console.log(`sent ${sent} each way; host to client ${r(got.snapshot)}; client to host ${r(got.input)}`);
    for(const k of kids)k.kill();fs.rmSync(dir,{recursive:true,force:true});process.exit(got.snapshot.length?0:1);},500);},seconds*1000);
}
setTimeout(()=>{console.log('FAIL no result');for(const k of kids)k.kill();process.exit(1);},seconds*1000+30000).unref();
