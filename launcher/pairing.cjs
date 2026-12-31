'use strict';
/* Swaps the two players' connection details over the home network, so nobody
 * has to copy files. The host shows a join code holding its address and a
 * one-off secret. Each side proves it knows the secret before the other uses
 * what it sent. Only public details cross: private keys never leave a PC.
 */
const crypto=require('node:crypto'),net=require('node:net');
const PORT=47445,MAX_LINE=4096,MAX_WRONG=10,VERSION='ironhold-pair-v1';
const ALPHABET='0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U
const HEX64=/^[0-9a-f]{64}$/,SAFE=/^[A-Za-z0-9_-]{1,32}$/;

const checksum=b=>crypto.createHash('sha256').update(b).digest()[0];
function parseIp(ip){
  const p=String(ip).split('.');
  if(p.length!==4||p.some(x=>!/^\d{1,3}$/.test(x)||+x>255))throw Error('IPv4 address required');
  return Buffer.from(p.map(Number));
}
function makeCode(ip,secret){
  const body=Buffer.concat([parseIp(ip),secret]);
  let bits=0n;for(const b of [...body,checksum(body)])bits=bits<<8n|BigInt(b);
  let out='';for(let i=0;i<16;i++){out=ALPHABET[Number(bits&31n)]+out;bits>>=5n;}
  return out.match(/.{4}/g).join('-');
}
function readCode(text){
  const s=String(text).toUpperCase().replace(/[\s-]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1');
  const bad=()=>Object.assign(Error('That code is not right. Check it against the other screen.'),{friendly:true});
  if(s.length!==16||[...s].some(c=>!ALPHABET.includes(c)))throw bad();
  let bits=0n;for(const c of s)bits=bits<<5n|BigInt(ALPHABET.indexOf(c));
  const all=Buffer.alloc(10);for(let i=9;i>=0;i--){all[i]=Number(bits&255n);bits>>=8n;}
  const body=all.subarray(0,9);
  if(checksum(body)!==all[9])throw bad();
  return {ip:[...body.subarray(0,4)].join('.'),secret:Buffer.from(body.subarray(4))};
}
const newSecret=()=>crypto.randomBytes(5);
// Slow on purpose: the secret is short enough to type.
const stretch=secret=>crypto.scryptSync(secret,VERSION,32,{N:1<<15,r:8,p:1,maxmem:64<<20});
const mac=(key,...parts)=>crypto.createHmac('sha256',key).update(JSON.stringify(parts)).digest('hex');
const same=(a,b)=>typeof a==='string'&&a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const validPort=p=>Number.isInteger(p)&&p>=1024&&p<=65535;
const plainIp=a=>String(a).replace(/^::ffff:/,'');

const REASONS={
  version:'The two PCs have different versions of Ironhold. Download the same version on both.',
  code:'The host did not accept that code. Ask for the code that is on its screen now.',
  full:'That match is already full.',
};
const friendly=m=>Object.assign(Error(m),{friendly:true});

/** One JSON object per line. */
function lines(socket,onLine){
  let buf='';socket.setEncoding('utf8');
  socket.on('data',d=>{buf+=d;let i;
    while((i=buf.indexOf('\n'))>=0){const row=buf.slice(0,i);buf=buf.slice(i+1);
      let v;try{v=JSON.parse(row);}catch{socket.destroy();return;}
      if(!v||typeof v!=='object'){socket.destroy();return;}
      onLine(v);if(socket.destroyed)return;}
    if(buf.length>MAX_LINE)socket.destroy();});
}
const send=(s,v)=>s.write(JSON.stringify(v)+'\n');

/** Wait for the joining player. `mine` is {endpointId, udpPort}; resolves to
 *  their {ip, endpointId, udpPort} once they have proved they know the code. */
function hostPairing({secret,build,session,mine,port=PORT,bind='0.0.0.0',admit=null}){
  const key=stretch(secret),open=new Set();let wrong=0,settle,fail;
  const done=new Promise((a,b)=>{settle=a;fail=b;});done.catch(()=>{});
  const server=net.createServer(s=>{
    open.add(s);s.on('close',()=>open.delete(s));s.on('error',()=>{});
    if(open.size>8){s.destroy();return;}
    s.setTimeout(10000,()=>s.destroy());
    const nonce=crypto.randomBytes(16).toString('hex');
    send(s,{kind:VERSION,nonce});
    lines(s,m=>{
      if(s.member){s.member.heard(m);return;}
      if(m.build!==build){s.end(JSON.stringify({error:'version'})+'\n');return;}
      if(!same(m.mac,mac(key,'join',nonce,m.nonce,m.build,m.endpointId,m.udpPort))){
        s.end(JSON.stringify({error:'code'})+'\n');
        if(++wrong>=MAX_WRONG){close();fail(friendly('Too many wrong codes were tried. Start again to get a new one.'));}
        return;
      }
      if(!HEX64.test(m.endpointId)||!validPort(m.udpPort)||m.endpointId===mine?.endpointId){s.destroy();return;}
      if(admit){admit(s,{ip:plainIp(s.remoteAddress),endpointId:m.endpointId,udpPort:m.udpPort},(...parts)=>mac(key,...parts,nonce,m.nonce));return;}
      const reply={session,...mine};
      s.end(JSON.stringify({...reply,mac:mac(key,'host',nonce,m.nonce,reply)})+'\n');
      settle({ip:plainIp(s.remoteAddress),endpointId:m.endpointId,udpPort:m.udpPort});
      server.close();
    });
  });
  function close(){server.close();for(const s of open)s.destroy();}
  const listening=new Promise((a,b)=>{server.once('error',b);server.listen(port,bind,()=>a(server.address().port));});
  return {listening,done,close,stop:()=>server.close()};
}

/* ---- three or four players ----
 * Everyone uses the same code and waits, still connected, until the host starts.
 * Players are numbered in the order they joined; when one leaves, those behind
 * move up. Every line after joining is signed and counted, both ways. */
const BEAT_MS=2000,QUIET_MS=8000,GAMES={teams:{least:4},ffa:{least:3}};
/** `mine` lists this PC's {endpointId, udpPort}, one per joining player. `changed`
 *  gets the lobby each time it changes. `start()` closes the lobby and returns
 *  {players, teams, links:[{id, mine, peer, session}]}, or null if too few are in. */
function hostLobby({secret,build,room,expires,game,mine,changed=()=>{},port=PORT,bind='0.0.0.0'}){
  let members=[],partner=null,over=false;
  const mate=()=>game!=='teams'||!members.length?null:members.includes(partner)?partner:members[Math.min(1,members.length-1)];
  const idOf=m=>'p'+(members.indexOf(m)+2);
  const teams=()=>{const m=mate();return m&&{p1:0,...Object.fromEntries(members.map(x=>[idOf(x),x===m?0:1]))};};
  const view=()=>({game,most:mine.length+1,least:GAMES[game].least,players:['p1',...members.map(idOf)],teams:teams()});
  const update=()=>{for(const m of members)m.say({lobby:{...view(),you:idOf(m)}});changed({...view(),ips:members.map(m=>m.peer.ip)});};
  const pair=hostPairing({secret,build,port,bind,admit(s,peer,sign){
    if(over||members.length>=mine.length||members.some(m=>m.peer.endpointId===peer.endpointId)){s.end(JSON.stringify({error:'full'})+'\n');return;}
    let out=0,back=0;
    const m=s.member={peer,socket:s,
      say(body,last){const row={n:++out,body,mac:sign('lobby',out,body)};last?s.end(JSON.stringify(row)+'\n'):send(s,row);},
      heard(v){if(v.n!==back+1||!same(v.mac,sign('here',v.n)))s.destroy();else back=v.n;}};
    members.push(m);s.setTimeout(QUIET_MS);
    s.on('close',()=>{if(over)return;members=members.filter(x=>x!==m);update();});
    update();
  }});
  const beat=setInterval(()=>{for(const m of members)m.say({lobby:{...view(),you:idOf(m)}});},BEAT_MS);
  const close=()=>{over=true;clearInterval(beat);pair.close();};
  pair.done.catch(()=>{over=true;clearInterval(beat);});
  return {listening:pair.listening,failed:pair.done,close,view:()=>({...view(),ips:members.map(m=>m.peer.ip)}),
    setPartner(id){const m=members.find(x=>idOf(x)===id);if(m&&!over){partner=m;update();}},
    start(){
      if(over||members.length+1<GAMES[game].least)return null;
      over=true;clearInterval(beat);
      const {players}=view(),sides=teams(),links=members.map((m,i)=>({id:players[i+1],mine:mine[i],peer:m.peer,
        session:{id:crypto.randomBytes(12).toString('hex'),room,mode:'pvp',rules:'duel',expires}}));
      members.forEach((m,i)=>m.say({start:{session:links[i].session,...mine[i],you:links[i].id,players,teams:sides}},true));
      pair.stop();return {players,teams:sides,links};
    }};
}
const goodPlayers=(a,least)=>Array.isArray(a)&&a.length>=least&&a.length<=4&&a.every((id,i)=>id==='p'+(i+1));
const goodTeams=(t,players)=>t===null||!!t&&typeof t==='object'&&Object.keys(t).length===players.length&&players.every(id=>t[id]===0||t[id]===1);
const goodSession=v=>!!v&&SAFE.test(v.id)&&SAFE.test(v.room)&&['pvp','coop'].includes(v.mode)&&['duel','gungame'].includes(v.rules)&&Number.isInteger(v.expires);

/** Join with a code. Resolves to {ip, endpointId, udpPort, session} of the host.
 *  For three or four players `onLobby` first gets each lobby change, and the
 *  result also has {you, players, teams}. */
function joinPairing({code,build,mine,port=PORT,timeout=8000,signal,onLobby=()=>{}}){
  const {ip,secret}=readCode(code),key=stretch(secret);
  return new Promise((resolve,reject)=>{
    const s=net.connect({host:ip,port});let nonces=null,count=0,beat=null;
    const end=e=>{clearInterval(beat);s.destroy();reject(count?friendly(e.message==='Cancelled.'?e.message:'The host closed the match, or the connection to it was lost.'):e);};
    const inLobby=m=>{
      const {body}=m,bad=()=>end(friendly('The host sent details that could not be verified.'));
      if(m.n!==count+1||!same(m.mac,mac(key,'lobby',m.n,body,...nonces))||!body){bad();return;}
      count=m.n;
      if(body.lobby){const l=body.lobby;
        if(!GAMES[l.game]||!goodPlayers(l.players,2)||!l.players.includes(l.you)||l.you==='p1'||!goodTeams(l.teams,l.players)){bad();return;}
        if(!beat){let n=0;s.setTimeout(QUIET_MS);
          const here=()=>send(s,{n:++n,mac:mac(key,'here',n,...nonces)});here();beat=setInterval(here,BEAT_MS);}
        onLobby(l);return;}
      const g=body.start;
      if(!g||!goodPlayers(g.players,3)||!g.players.includes(g.you)||g.you==='p1'||!goodTeams(g.teams,g.players)
        ||!HEX64.test(g.endpointId)||!validPort(g.udpPort)||!goodSession(g.session)){bad();return;}
      clearInterval(beat);s.removeAllListeners('close');s.destroy();resolve({ip,...g});
    };
    signal?.addEventListener('abort',()=>end(friendly('Cancelled.')),{once:true});
    s.setTimeout(timeout,()=>end(friendly(`Could not reach the host at ${ip}. Check that both PCs are on the same network, and that the host allowed Ironhold through its firewall.`)));
    s.on('error',e=>end(friendly(e.code==='ECONNREFUSED'
      ?`The PC at ${ip} is not waiting for a player. Ask the host for a new code.`
      :`Could not reach the host at ${ip} (${e.code||e.message}). Check that both PCs are on the same network.`)));
    s.on('close',()=>end(friendly('The host closed the connection. Ask for a new code.')));
    lines(s,m=>{
      if(!nonces){
        if(m.kind!==VERSION||typeof m.nonce!=='string'){end(friendly('Something else answered at the host address.'));return;}
        nonces=[m.nonce,crypto.randomBytes(16).toString('hex')];
        send(s,{build,nonce:nonces[1],...mine,mac:mac(key,'join',...nonces,build,mine.endpointId,mine.udpPort)});
        return;
      }
      if(m.error){end(friendly(REASONS[m.error]||'The host refused the connection.'));return;}
      if(m.body){inLobby(m);return;}
      const reply={session:m.session,endpointId:m.endpointId,udpPort:m.udpPort},v=m.session;
      if(!same(m.mac,mac(key,'host',...nonces,reply))||!HEX64.test(m.endpointId)||!validPort(m.udpPort)
        ||!v||!SAFE.test(v.id)||!SAFE.test(v.room)||!['pvp','coop'].includes(v.mode)||!['duel','gungame'].includes(v.rules)||!Number.isInteger(v.expires)){
        end(friendly('The host sent details that could not be verified.'));return;
      }
      s.removeAllListeners('close');s.destroy();
      resolve({ip,...reply});
    });
  });
}
module.exports={PORT,makeCode,readCode,newSecret,hostPairing,hostLobby,joinPairing};
