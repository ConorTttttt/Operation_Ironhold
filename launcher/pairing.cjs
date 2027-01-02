'use strict';
/* Swaps the two players' connection details over the home network, so nobody
 * has to copy files. The host shows a join code holding its address and a
 * one-off secret. Each side proves it knows the secret before the other uses
 * what it sent. Only public details cross: private keys never leave a PC.
 */
const crypto=require('node:crypto'),net=require('node:net'),fs=require('node:fs'),path=require('node:path');
const {rank}=require('./quality.cjs'),{isLocal}=require('./home-network.cjs');
// The game is beside this folder in the app, and further away in the repository.
const shared=f=>require(['../game','../operation-ironhold-phase4-4/ironhold'].map(d=>path.join(__dirname,d,'multiplayer',f)).find(f=>fs.existsSync(f)));
const Modes=shared('modes.js'),Maps=shared('maps.js'),Missions=shared('missions.js');
const PORT=47445,MAX_LINE=8192,MAX_WRONG=10,VERSION='ironhold-pair-v1';
const ALPHABET='0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U
const HEX64=/^[0-9a-f]{64}$/,SAFE=/^[A-Za-z0-9_-]{1,32}$/;

const checksum=b=>crypto.createHash('sha256').update(b).digest()[0];
function parseIp(ip){
  const p=String(ip).split('.');
  if(p.length!==4||p.some(x=>!/^\d{1,3}$/.test(x)||+x>255))throw Error('IPv4 address required');
  if(!isLocal(p.map(Number).join('.')))throw Error('A join code never holds an internet address');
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
  const ip=[...body.subarray(0,4)].join('.');
  if(!isLocal(ip))throw Object.assign(Error('That code is for a PC on the internet. Ironhold only connects PCs on the same home network.'),{friendly:true});
  return {ip,secret:Buffer.from(body.subarray(4))};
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
  full:'That match is already full. The host can change to a game for more players.',
};
const friendly=(m,more)=>Object.assign(Error(m),{friendly:true,...more});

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
 *  their {ip, endpointId, udpPort}, and the address of this PC they reached as `local`,
 *  once they have proved they know the code. */
function hostPairing({secret,build,session,mine,port=PORT,bind='0.0.0.0',admit=null}){
  const key=stretch(secret),open=new Set();let wrong=0,settle,fail;
  const done=new Promise((a,b)=>{settle=a;fail=b;});done.catch(()=>{});
  const server=net.createServer(s=>{
    // Somebody on the internet learns nothing, not even that this is Ironhold.
    if(!isLocal(plainIp(s.remoteAddress))){s.destroy();return;}
    open.add(s);s.on('close',()=>open.delete(s));s.on('error',()=>{});
    if(open.size>12){s.destroy();return;}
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
      if(admit){admit(s,{ip:plainIp(s.remoteAddress),local:plainIp(s.localAddress),endpointId:m.endpointId,udpPort:m.udpPort},(...parts)=>mac(key,...parts,nonce,m.nonce));return;}
      const reply={session,...mine};
      s.end(JSON.stringify({...reply,mac:mac(key,'host',nonce,m.nonce,reply)})+'\n');
      settle({ip:plainIp(s.remoteAddress),local:plainIp(s.localAddress),endpointId:m.endpointId,udpPort:m.udpPort});
      server.close();
    });
  });
  function close(){server.close();for(const s of open)s.destroy();}
  const listening=new Promise((a,b)=>{server.once('error',b);server.listen(port,bind,()=>a(server.address().port));});
  return {listening,done,close,stop:()=>server.close()};
}

/* ---- the lobby: two to eight players ----
 * Everyone uses the same code and waits, still connected, until the host starts.
 * Players are numbered in the order they joined; when one leaves, those behind
 * move up. Every line after joining is signed and counted, both ways.
 * Each pair of players gets a connection of its own, so that any of them can host: the
 * best connected starts, and another can take over. So everyone sends a {endpointId,
 * udpPort} for each player they may meet, a port for measuring (quality.cjs), and then
 * what they measured.
 * The host can have bots take the places nobody does. They run on the PC that hosts the
 * match, always have the last numbers, and need no connection and can't host.
 * The host can change the game while people wait, to any with room for all of them. So
 * everyone sends places for the largest game at once. */
const BEAT_MS=2000,QUIET_MS=8000,SKILLS=['easy','regular','hard'];
/** A mode by its id in modes.js, or null. */
const lobbyMode=id=>Modes.get(id);
/** What the network calls it: it only knows players against each other, and players together. */
const wireMode=m=>m.sides==='squad'||m.id==='coop'?'coop':'pvp';
const goodPlace=p=>!!p&&HEX64.test(p.endpointId)&&validPort(p.udpPort);
const goodPlaces=a=>Array.isArray(a)&&a.length>=2&&a.length<=7&&a.every(goodPlace)&&new Set(a.map(p=>p.endpointId)).size===a.length;
const goodResults=r=>!!r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length<=7&&Object.entries(r).every(([k,v])=>HEX64.test(k)&&Number.isFinite(v)&&v>=0&&v<=1000);
/** `mine` lists this PC's {endpointId, udpPort}, one per joining player there may be in any game it can change to; `probe` is its
 *  measuring port and `results` what it has measured. `changed` gets the lobby each time
 *  it changes. `bots` is how good the bots in empty places are, or null for none.
 *  `start()` closes the lobby and returns {players, bots, skill, teams, order,
 *  links:[{id, role, mine, peer, session}]}, or null if someone is still missing. */
function hostLobby({secret,build,room,expires,game,mine,bots:fill=null,probe=null,results=()=>({}),changed=()=>{},port=PORT,bind='0.0.0.0'}){
  let playing=lobbyMode(game);
  /** How many the game has room for, and how good its bots are. What was chosen for bots is kept while a game can't have any. */
  const most=()=>Modes.mostOf(playing),skill=()=>playing.bots===false?null:fill;
  let members=[],partner=null,over=false;
  const idOf=m=>'p'+(members.indexOf(m)+2);
  const people=()=>['p1',...members.map(idOf)],botIds=()=>skill()?Array.from({length:most()-1},(_,i)=>'p'+(i+2)).slice(members.length):[];
  const least=()=>skill()?1:playing.least;
  /** Just two people in a match that isn't co-op: an ordinary pair, which whoever made the lobby hosts. */
  const asPair=()=>!skill()&&members.length===1&&playing.sides!=='squad';
  /* Teams of more than two. The first to join is with the host, and later ones go where there are fewer people, unless
   * the host has moved them. Bots fill both teams up. */
  const big=()=>playing.sides==='teams'&&most()>4,moved=new Map();
  const bigTeams=()=>{
    const half=most()/2,out={p1:0},count=[1,0],put=(id,side)=>{const to=count[side]<half?side:1-side;out[id]=to;count[to]++;};
    for(const m of members)if(moved.has(m))put(idOf(m),moved.get(m));
    for(const [i,m] of members.entries())if(!moved.has(m))put(idOf(m),i&&count[0]>count[1]?1:0);
    for(const id of botIds())put(id,0);
    if(!count[1]&&members.length)out[idOf(members.at(-1))]=1; // nobody to play against
    return out;
  };
  /** The host's teammate: a player, or the first bot. */
  const mate=()=>{const first=botIds()[0];return playing.sides!=='teams'?null:partner==='bot'&&first?first:members.includes(partner)?idOf(partner)
    :members.length?idOf(members[Math.min(1,members.length-1)]):first||null;};
  const teams=()=>{if(big())return bigTeams();const m=mate();return m&&{p1:0,...Object.fromEntries([...people(),...botIds()].slice(1).map(id=>[id,id===m?0:1]))};};
  const ranked=()=>asPair()?{order:people()}:rank([{id:'p1',key:mine[0].endpointId,results:results()},...members.map(m=>({id:idOf(m),key:m.peer.endpointId,results:m.results}))]);
  // Who to measure. Everyone knows the host's address already, from the code.
  const peers=()=>[{key:mine[0].endpointId,ip:null,port:probe},...members.map(m=>({key:m.peer.endpointId,ip:m.peer.ip,port:m.probe}))].filter(p=>p.port);
  const set=()=>members.length+1>=least()&&members.every(m=>m.places);
  const view=()=>({game:playing.id,map:Maps.mapOf(room),level:Missions.levelOf(room),order:ranked().order,measured:!!ranked().average,set:set(),peers:peers(),most:most(),least:least(),players:people(),joined:['p1',...members.filter(m=>m.places).map(idOf)],bots:botIds(),skill:skill(),teams:teams()});
  const update=()=>{for(const m of members)m.say({lobby:{...view(),you:idOf(m)}});changed(view());};
  const pair=hostPairing({secret,build,port,bind,admit(s,peer,sign){
    if(over||members.length>=most()-1||members.some(m=>m.peer.endpointId===peer.endpointId)){s.end(JSON.stringify({error:'full'})+'\n');return;}
    let out=0,back=0;
    const m=s.member={peer,socket:s,
      say(body,last){const row={n:++out,body,mac:sign('lobby',out,body)};last?s.end(JSON.stringify(row)+'\n'):send(s,row);},
      heard(v){
        const b=v.body;
        if(v.n!==back+1||!same(v.mac,sign('here',v.n,b))||b&&(b.places!==undefined&&!(goodPlaces(b.places)&&b.places.length>=mine.length)||b.probe!==undefined&&!validPort(b.probe)||b.results!==undefined&&!goodResults(b.results))){s.destroy();return;}
        back=v.n;if(!b||over)return;
        if(b.results)m.results=b.results;
        if(b.places&&!m.places){m.places=b.places;m.probe=b.probe;update();}
      }};
    members.push(m);s.setTimeout(QUIET_MS);
    s.on('close',()=>{if(over)return;members=members.filter(x=>x!==m);update();});
    update();
  }});
  const beat=setInterval(update,BEAT_MS);
  const close=()=>{over=true;clearInterval(beat);pair.close();};
  pair.done.catch(()=>{over=true;clearInterval(beat);});
  return {listening:pair.listening,failed:pair.done,close,view,
    setBots(to){if(!over&&playing.bots!==false&&(to===null||SKILLS.includes(to))){fill=to;update();}},
    /** Another game, in a room that says its map and level. False when it hasn't room for everyone here. */
    setGame(id,inRoom){
      const to=lobbyMode(id);if(over||!to||Modes.mostOf(to)<members.length+1||Modes.mostOf(to)>mine.length+1)return false;
      playing=to;room=inRoom;update();return true;
    },
    setPartner(id){const m=id==='bot'?id:members.find(x=>idOf(x)===id);if(m&&!over){partner=m;update();}},
    /** In teams of more than two: puts a player on the host's team (0) or the other (1). If that one is
     *  full of people, the last of them to join goes the other way. */
    setTeam(id,side){
      const m=members.find(x=>idOf(x)===id);if(!big()||over||!m||![0,1].includes(side))return;
      const now=bigTeams();if(now[id]===side)return;
      for(const x of members)moved.set(x,now[idOf(x)]);
      const there=members.filter(x=>moved.get(x)===side);moved.set(m,side);
      if(there.length+(side?0:1)>=most()/2)moved.set(there.at(-1),1-side);
      update();
    },
    start(){
      if(over||!set())return null;
      over=true;clearInterval(beat);
      const {players:here,bots,order}=view(),players=[...here,...bots],sides=teams(),all=[{ip:null,places:mine},...members.map(m=>({ip:m.peer.ip,places:m.places}))];
      // Player a's nth place is for the nth of the others. In a pair, the lower number is called the host.
      const links=here.map(()=>[]),place=(a,b)=>b<a?b:b-1;
      for(let a=0;a<all.length;a++)for(let b=a+1;b<all.length;b++){
        const session={id:crypto.randomBytes(12).toString('hex'),room,mode:wireMode(playing),rules:playing.rules,expires};
        for(const [x,y] of [[a,b],[b,a]])links[x].push({id:players[y],role:x<y?'host':'client',place:place(x,y),session,peer:{ip:all[y].ip,...all[y].places[place(y,x)]}});
      }
      members.forEach((m,i)=>m.say({start:{game:playing.id,you:players[i+1],players,bots,skill:skill(),teams:sides,order,links:links[i+1]}},true));
      pair.stop();return {game:playing.id,room,players,bots,skill:skill(),teams:sides,order,links:links[0].map(({place,...l},i)=>({...l,mine:mine[place],...(members[i]&&{local:members[i].peer.local})}))};
    }};
}
const goodPlayers=(a,least,most=Modes.LIMIT)=>Array.isArray(a)&&a.length>=least&&a.length<=most&&a.every((id,i)=>id==='p'+(i+1));
/** The last places, never the host's or the only other player's. */
const goodBots=(g,all)=>Array.isArray(g.bots)&&g.bots.length<=all.length-2&&g.bots.every((id,i)=>id===all[all.length-g.bots.length+i])&&!g.bots.includes(g.you)
  &&(g.skill===null?!g.bots.length:SKILLS.includes(g.skill));
const goodTeams=(t,players)=>t===null||!!t&&typeof t==='object'&&Object.keys(t).length===players.length&&players.every(id=>t[id]===0||t[id]===1);
const goodOrder=(o,players)=>Array.isArray(o)&&o.length===players.length&&players.every(id=>o.includes(id));
const goodPeers=a=>Array.isArray(a)&&a.length<=Modes.LIMIT&&a.every(p=>!!p&&HEX64.test(p.key)&&validPort(p.port)&&(p.ip===null||isLocal(p.ip)));
const goodLinks=(a,g)=>Array.isArray(a)&&a.length===g.players.length-g.bots.length-1&&a.every((l,i)=>!!l&&l.id===g.players.filter(id=>id!==g.you)[i]&&l.role===(g.you<l.id?'host':'client')
  &&l.place===i&&goodSession(l.session)&&goodPlace(l.peer)&&(l.peer.ip===null?l.id==='p1':isLocal(l.peer.ip)));
const goodSession=v=>!!v&&SAFE.test(v.id)&&SAFE.test(v.room)&&['pvp','coop'].includes(v.mode)&&Modes.RULE_NAMES.includes(v.rules)&&Number.isInteger(v.expires);

/** Join with a code. Resolves to {ip, endpointId, udpPort, session} of the host, and the
 *  address this PC reached it from as `local`.
 *  With a lobby `onLobby` first gets each lobby change and the lobby's
 *  key, `details(most)` is asked once for {places, probe}, a place for each of the others there may be in the largest game, `results` for what was measured, and
 *  the result is {ip, you, players, bots, skill, teams, order, links:[{id, role, mine, peer, session}]}.
 *  An error with `away` means that nobody is hosting there now, and it may be worth trying again. */
function joinPairing({code,build,mine,port=PORT,timeout=8000,signal,onLobby=()=>{},details=async()=>({}),results=()=>({})}){
  const {ip,secret}=readCode(code),key=stretch(secret);
  return new Promise((resolve,reject)=>{
    const s=net.connect({host:ip,port});let local=null;s.on('connect',()=>{local=plainIp(s.localAddress);});let nonces=null,count=0,beat=null,places=null;
    const end=e=>{clearInterval(beat);s.destroy();reject(count?friendly(e.message==='Cancelled.'?e.message:'The host closed the match, or the connection to it was lost.'):e);};
    const inLobby=m=>{
      const {body}=m,bad=()=>end(friendly('The host sent details that could not be verified.'));
      if(m.n!==count+1||!same(m.mac,mac(key,'lobby',m.n,body,...nonces))||!body){bad();return;}
      count=m.n;
      if(body.lobby){const l=body.lobby,all=[].concat(l.players,l.bots);
        if(!lobbyMode(l.game)||!goodPlayers(l.players,2)||!l.players.includes(l.you)||l.you==='p1'||!goodPlayers(all,2,Modes.mostOf(lobbyMode(l.game)))||l.most!==Modes.mostOf(lobbyMode(l.game))||!goodBots(l,all)||!goodTeams(l.teams,all)||!goodOrder(l.order,l.players)||!goodPeers(l.peers)||!Array.isArray(l.joined)||!l.joined.every(id=>l.players.includes(id))){bad();return;}
        if(!beat){let n=0;s.setTimeout(QUIET_MS);
          const here=body=>{if(s.writable)send(s,{n:++n,body,mac:mac(key,'here',n,body,...nonces)});};
          beat=setInterval(()=>here({results:results()}),BEAT_MS);here({});
          details(Modes.LIMIT).then(d=>{if(!d.places)return;places=d.places;here(d);},end);}
        onLobby({...l,peers:l.peers.filter(p=>p.key!==mine.endpointId).map(p=>({...p,ip:p.ip??ip}))},key);return;}
      const g=body.start;
      if(!g||!lobbyMode(g.game)||!goodPlayers(g.players,lobbyMode(g.game).least<3?2:3,Modes.mostOf(lobbyMode(g.game)))||!g.players.includes(g.you)||g.you==='p1'||!goodBots(g,g.players)||!goodTeams(g.teams,g.players)
        ||!goodOrder(g.order,g.players.filter(id=>!g.bots.includes(id)))||!goodLinks(g.links,g)||!places||places.length<g.links.length){bad();return;}
      clearInterval(beat);s.removeAllListeners('close');s.destroy();
      resolve({ip,...g,links:g.links.map(({place,...l})=>({...l,mine:places[place],local,peer:{...l.peer,ip:l.peer.ip??ip}}))});
    };
    signal?.addEventListener('abort',()=>end(friendly('Cancelled.')),{once:true});
    s.setTimeout(timeout,()=>end(friendly(`Could not reach the host. Check that both PCs are on the same network, and that the host allowed Ironhold through its firewall.`,{away:true})));
    s.on('error',e=>end(friendly(e.code==='ECONNREFUSED'
      ?'That PC is not waiting for a player. Ask the host for a new code.'
      :`Could not reach the host (${e.code||'no answer'}). Check that both PCs are on the same network.`,{away:true})));
    s.on('close',()=>end(friendly('The host closed the connection. Ask for a new code.',{away:true})));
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
        ||!v||!SAFE.test(v.id)||!SAFE.test(v.room)||!['pvp','coop'].includes(v.mode)||!Modes.RULE_NAMES.includes(v.rules)||!Number.isInteger(v.expires)){
        end(friendly('The host sent details that could not be verified.'));return;
      }
      s.removeAllListeners('close');s.destroy();
      resolve({ip,local,...reply});
    });
  });
}
module.exports={lobbyMode,wireMode,Modes,PORT,stretch,makeCode,readCode,newSecret,hostPairing,hostLobby,joinPairing};
