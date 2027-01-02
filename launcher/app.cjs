'use strict';
/* The Ironhold playtest app: serves the game to a browser on this PC, pairs
 * with the other player, and runs the MoQ connection. The same code runs on
 * Windows and Linux, packaged (main.cjs) or from the repository:
 *   node launcher/app.cjs
 */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const http=require('node:http'),net=require('node:net'),dgram=require('node:dgram'),cp=require('node:child_process');
const {THREE,sourceFiles,fingerprint,sha256}=require('./files.cjs');
const {createProgress}=require('./progress.cjs'),pairing=require('./pairing.cjs'),{createProber}=require('./quality.cjs'),{isLocal,whyNotHost,withoutAddresses}=require('./home-network.cjs');
const HOURS=4,BACK_MS=15*60000;
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.cjs':'text/javascript; charset=utf-8','.glb':'model/gltf-binary','.jpg':'image/jpeg','.png':'image/png','.flac':'audio/flac','.woff2':'font/woff2'};

/* ---- the connection, in its own process ---------------------------------- */
function runSidecar(){
  const {createSidecar}=require(process.env.IRONHOLD_SIDECAR),v=process.env;
  // Drawing can use every processor, and Windows then left the connection waiting
  // for seconds. It needs very little time, so it goes first. Linux doesn't allow this.
  const priority=os.constants.priority.PRIORITY_ABOVE_NORMAL;
  try{os.setPriority(priority);}catch{}
  const app=createSidecar({role:v.IRONHOLD_ROLE,room:v.IRONHOLD_ROOM,mode:v.IRONHOLD_MODE,port:+v.IRONHOLD_LOCAL_PORT,
    token:v.IRONHOLD_LOCAL_TOKEN,driver:v.IRONHOLD_MOQ_DRIVER,driverSha256:v.IRONHOLD_MOQ_DRIVER_SHA256,
    moqDialect:'moq-ietf-draft16',admissionType:'manual-pinned-lan',priority,links:v.IRONHOLD_LINKS?JSON.parse(v.IRONHOLD_LINKS):null});
  const stop=()=>app.close().finally(()=>process.exit(0));
  // The app holds the other end of stdin, so this also fires if the app dies.
  process.stdin.on('end',stop).on('error',stop).resume();
  process.on('SIGINT',()=>{});
  app.listen().then(()=>console.log('SIDECAR_LISTENING'),e=>{console.error(e.message);process.exit(1);});
}

/* ---- this PC ------------------------------------------------------------- */
/** The addresses other PCs on the home network use for this one, best guess first. Never an internet address: throws if there is no other. */
async function addresses(){
  const route=await new Promise(r=>{ // asks the system which address it would use; sends nothing
    const s=dgram.createSocket('udp4');s.on('error',()=>{s.close();r(null);});
    s.connect(9,'192.0.2.1',()=>{const a=s.address().address;s.close();r(a);});});
  const all=Object.entries(os.networkInterfaces()).flatMap(([name,list])=>list
    .filter(a=>a.family==='IPv4'&&!a.internal&&!a.address.startsWith('169.254.')).map(a=>({name,ip:a.address})));
  const home=all.filter(a=>isLocal(a.ip));if(!home.length)throw Error(whyNotHost(all));
  const rank=a=>(a.ip===route?0:4)
    +(/vethernet|wsl|virtualbox|vmware|docker|^br-|^veth|virbr|tailscale|zerotier|tun|tap/i.test(a.name)?8:0);
  return home.sort((a,b)=>rank(a)-rank(b));
}
async function freePort(first,udp){
  for(let p=first;p<first+20;p++){
    const ok=await new Promise(r=>{
      const s=udp?dgram.createSocket('udp4'):net.createServer();
      s.once('error',()=>r(false));
      const got=()=>s.close(()=>r(true));
      udp?s.bind({port:p,address:'0.0.0.0',exclusive:true},got):s.listen({port:p,host:'127.0.0.1',exclusive:true},got);});
    if(ok)return p;
  }
  throw Error(`no free port near ${first}`);
}
function openBrowser(url){
  const [cmd,args]=process.platform==='win32'?['rundll32',['url.dll,FileProtocolHandler',url]]
    :process.platform==='darwin'?['open',[url]]:['xdg-open',[url]];
  try{const c=cp.spawn(cmd,args,{stdio:'ignore',detached:true});c.on('error',()=>{});c.unref();}catch{}
}

/* ---- the app ------------------------------------------------------------- */
async function createApp({game,driver,build,data,three,log=()=>{},pairPort=pairing.PORT}){
  const maps=require(path.join(game,'multiplayer/maps.js')),missions=require(path.join(game,'multiplayer/missions.js'));
  const {Modes}=pairing,offered=Modes.LIST.filter(m=>!m.hidden).map(m=>({id:m.id,name:m.name,group:m.group,sides:m.sides,note:m.note,bots:m.bots!==false,map:m.map,most:Modes.mostOf(m),alone:Modes.alone(m.id)}));
  const page=fs.readFileSync(path.join(__dirname,'page.html'),'utf8')
    .replace('__MODES__',JSON.stringify(offered))
    .replace('__MAPS__',JSON.stringify(maps.LIST.map(({id,name,note,about,views,mission})=>({id,name,note,about,views,mission}))));
  const contentSha=sha256(fs.readFileSync(path.join(game,'index.html'))),driverSha=sha256(fs.readFileSync(driver));
  const apiToken=crypto.randomBytes(24).toString('base64url');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ironhold-')); // private to this user
  const logFile=path.join(data,'ironhold.log');fs.mkdirSync(data,{recursive:true});
  fs.writeFileSync(logFile,`Ironhold ${build} on ${process.platform} ${os.release()}, ${new Date().toISOString()}\n`);
  const note=text=>{const m=withoutAddresses(text);log(m);try{fs.appendFileSync(logFile,m+'\n');}catch{}};
  const progress=createProgress({dir:data,XP:require(path.join(game,'multiplayer/xp.js')),note});
  // party: how to meet the same people again after a match, {secret, game, bots, map, level} for whoever opened the lobby and {code} for the others.
  let state={phase:'idle'},current=null,party=null,port=0;

  // These follow the page's port, so two copies on one PC never pick the same one.
  // In a match of more than two everyone uses one port per other player, ten apart, and one more to measure with.
  const udpPort=(place=0)=>freePort(47443+place*10+port-8123,true);
  function configFor({role,session,mine,peer,local='127.0.0.1',key,either=false}){
    const file=path.join(temp,`config-${crypto.randomBytes(4).toString('hex')}.json`);
    fs.writeFileSync(file,JSON.stringify({role,room:session.room,mode:session.mode,session_id:session.id,
      local_agent:'ironhold_'+role,peer_agent:'ironhold_'+(role==='host'?'client':'host'),
      peer_endpoint_id:peer?.endpointId||'PENDING',peer_ip:peer?`${peer.ip}:${peer.udpPort}`:'127.0.0.1:12345',
      bind_ip:`${local}:${mine.udpPort}`,key_file:key,content_sha256:contentSha,expires_unix:session.expires,...(either&&{either})}),{mode:0o600});
    return file;
  }
  /** A fresh identity for one match. Also proves the driver can run on this PC. */
  async function identity(udpPort){
    const key=path.join(temp,`key-${crypto.randomBytes(4).toString('hex')}.bin`);
    fs.writeFileSync(key,crypto.randomBytes(32),{mode:0o600});
    const session={room:'setup',mode:'pvp',id:'setup',expires:Math.floor(Date.now()/1000)+600};
    const file=configFor({role:'host',session,mine:{udpPort},key});
    const id=await new Promise((ok,no)=>cp.execFile(driver,['identity'],{env:{...process.env,IRONHOLD_MOQ_CONFIG:file},timeout:20000,windowsHide:true},
      (e,out,err)=>e?no(Error(`The network driver did not start. Antivirus software may have blocked ${driver}\n${err||e.message}`)):ok(out.trim())));
    if(!/^[0-9a-f]{64}$/.test(id))throw Error('The network driver gave an unexpected answer.');
    return {key,mine:{endpointId:id,udpPort}};
  }
  /** What the page needs to know about a match of more than two. */
  function describe(q,group){
    q.set('players',group.players.length);q.set('you',group.you);q.set('order',group.order.join());
    if(group.teams)q.set('teams',group.players.map(id=>group.teams[id]).join(''));
    if(group.bots.length)q.set('bots',group.bots.map(id=>id.slice(1)).join(''));
    if(group.skill)q.set('bot',group.skill); // also for the places of people who leave
  }
  /** `group` is {players, bots, skill, teams, order, you, links} in a match of more than two: one
   *  link per other person, instead of a single peer. The first in `order` hosts. */
  async function connect(run,role,session,me,peer,group=null){
    const links=group?.links;
    const sidecarPort=await freePort(9564+port-8123),token=crypto.randomBytes(27).toString('base64url');
    if(run.cancelled)return;
    const env=links?{IRONHOLD_LINKS:JSON.stringify(links.map(l=>({id:l.id,role:l.role,env:{IRONHOLD_MOQ_CONFIG:configFor({...l,either:true})}})))}
      :{IRONHOLD_MOQ_CONFIG:configFor({role,session,...me,peer,local:peer.local})};
    // Packaged, process.execPath is this app, so the variable picks what it does.
    const args=require('node:sea').isSea()?[]:[__filename];
    const child=cp.spawn(process.execPath,args,{stdio:['pipe','pipe','pipe'],windowsHide:true,env:{...process.env,
      IRONHOLD_RUN:'sidecar',IRONHOLD_SIDECAR:path.join(game,'network/moq/sidecar.cjs'),
      IRONHOLD_LOCAL_PORT:String(sidecarPort),IRONHOLD_ROLE:role,IRONHOLD_ROOM:session.room,IRONHOLD_MODE:session.mode,
      IRONHOLD_LOCAL_TOKEN:token,IRONHOLD_ALLOW_MANUAL_LAN:'1',IRONHOLD_MOQ_DRIVER:driver,
      IRONHOLD_MOQ_DRIVER_SHA256:driverSha,...env}});
    run.child=child;child.stdin.on('error',()=>{});
    await new Promise((ok,no)=>{
      child.stdout.on('data',b=>{if(String(b).includes('SIDECAR_LISTENING'))ok();});
      child.stderr.on('data',b=>note(String(b).trimEnd()));
      child.on('error',no);
      child.on('exit',c=>{no(Error(`The connection stopped (code ${c}).`));
        if(!run.cancelled)note(`The connection process stopped (code ${c}).`);});
    });
    if(run.cancelled)return;
    const q=new URLSearchParams({localmp:role,mode:session.mode,room:session.room,transport:'moq',moqToken:token,menu:1,lobby:1});
    if(session.rules!=='duel')q.set('rules',session.rules);
    if(sidecarPort!==9564)q.set('sidecar',`ws://127.0.0.1:${sidecarPort}/game`);
    if(group)describe(q,group);
    state={phase:'ready',role,mode:session.mode,url:`/index.html?${q}`};
    note('Paired. Opening the game.');
  }
  // Resolves when the last match's connection has let go of its ports, so that the next one gets the same ones.
  let released=Promise.resolve();
  function stop(){
    const old=current?.child;
    if(old&&old.exitCode===null&&old.signalCode===null)released=Promise.race([new Promise(r=>old.once('exit',r)),new Promise(r=>setTimeout(r,4000))]);
    if(current){current.cancelled=true;current.pair?.close();current.prober?.close();current.abort?.abort();current.child?.stdin.end();}
    current=null;state={phase:'idle'};
  }
  /** Runs one attempt; a newer attempt or Cancel makes this one's result irrelevant. */
  function begin(work){
    stop();const run=current={cancelled:false};
    work(run).catch(e=>{if(run.cancelled)return;
      if(!e.friendly)note(e.stack||e.message);
      stop();state={phase:'error',message:e.message};});
  }
  /** A new room for a game. Its name says the map, which some games choose themselves, and a mission's level. */
  const roomOn=(playing,map,level)=>maps.roomFor(playing.map||map,(playing.file==='mission'?missions.word(level):'')+'match-'+crypto.randomBytes(4).toString('hex'));
  /** One per player this PC may be connected to. */
  const identities=async(count,first=null)=>{const ports=[];for(let i=first?1:0;i<count;i++)ports.push(await udpPort(i));
    return [...(first?[first]:[]),...await Promise.all(ports.map(identity))];};
  /** Starts measuring the connections to the others in the lobby. Returns the port it uses. */
  async function measure(run,me,key,count){
    const port=await udpPort(count),prober=createProber({me:me.mine.endpointId,key,port});
    run.prober?.close();run.prober=prober;if(run.cancelled)prober.close();
    return await prober.listening?port:undefined;
  }
  const startGroup=(run,session,go,places)=>go.players.length===2&&pairing.lobbyMode(go.game).sides!=='squad'?startPair(run,go.links[0],places):connect(run,go.order[0]===go.you?'host':'client',session,null,null,
    {...go,links:go.links.map(l=>({...l,key:places.find(p=>p.mine.endpointId===l.mine.endpointId).key}))});
  /** Two who met in the lobby and have no bots play like any other two. */
  const startPair=(run,l,places)=>connect(run,l.role,l.session,{key:places.find(p=>p.mine.endpointId===l.mine.endpointId).key,mine:l.mine},{...l.peer,local:l.local});
  /** Everyone waits in the lobby until the host starts, and the host can change the game. With the secret
   *  of an earlier lobby the code is the same, so the others can come back to it. */
  const hostGroup=({game,bots,map,level,secret=pairing.newSecret()})=>begin(async run=>{
    party={secret,game,bots,map,level};
    state={phase:'starting'};await released;
    const ips=await addresses();
    const others=Modes.LIMIT-1,places=await identities(others);
    if(run.cancelled)return;
    const codes=ips.map(a=>({name:a.name,code:pairing.makeCode(a.ip,secret)}));
    const probe=await measure(run,places[0],pairing.stretch(secret),others);
    if(run.cancelled)return;
    const show=({peers,...view})=>{if(run.cancelled)return;state={phase:'lobby',role:'host',you:'p1',codes,...view};
      run.prober.setPeers(peers.filter(p=>p.ip));};
    const lobby=run.pair=run.lobby=pairing.hostLobby({secret,build,room:roomOn(pairing.lobbyMode(game),map,level),expires:Math.floor(Date.now()/1000)+HOURS*3600,
      game,bots,mine:places.map(p=>p.mine),probe,results:run.prober.results,changed:show,port:pairPort});
    await lobby.listening.catch(e=>{throw e.code==='EADDRINUSE'?Error('Another copy of Ironhold is already hosting on this PC.'):e;});
    if(run.cancelled){lobby.close();return;}
    show(lobby.view());
    const go=await Promise.race([lobby.failed,new Promise(r=>{run.go=()=>{const g=lobby.start();if(g)r(g);};})]);
    if(run.cancelled)return;
    run.prober.close();
    const playing=pairing.lobbyMode(go.game),mode=pairing.wireMode(playing),session={room:go.room,mode,rules:playing.rules};
    if(!go.links.length){ // everyone else is a bot, so there is nobody to connect to
      const q=new URLSearchParams({localmp:'host',mode,room:session.room,transport:'bot',menu:1,lobby:1});if(playing.rules!=='duel')q.set('rules',playing.rules);describe(q,{...go,you:'p1'});
      state={phase:'ready',role:'host',mode,url:`/index.html?${q}`};return;
    }
    state={phase:'starting'};
    await startGroup(run,session,{...go,you:'p1'},places);
  });
  /** The host changes the game, map or level of the lobby. */
  function change({game,map,level}){
    const lobby=current?.lobby,to=pairing.lobbyMode(game);
    if(to&&lobby?.setGame(game,roomOn(to,map,level)))Object.assign(party,{game,map,level});
  }
  /** `back`: to a lobby this PC was in before. Its host may not be there yet, so keep trying for a while. */
  const join=(code,back=false)=>begin(async run=>{
    pairing.readCode(code);party={code};state={phase:'joining',back};await released;
    const me=await identity(await udpPort());
    if(run.cancelled)return;
    run.abort=new AbortController();
    let places=null,lobbyKey=null,others=[];
    const attempt=()=>pairing.joinPairing({code,build,mine:me.mine,port:pairPort,signal:run.abort.signal,
      onLobby:({peers,...l},key)=>{if(run.cancelled)return;state={phase:'lobby',role:'client',...l};lobbyKey=key;others=peers;run.prober?.setPeers(peers);},
      details:async most=>{places=await identities(most-1,me);const probe=await measure(run,me,lobbyKey,most-1);run.prober.setPeers(others);return {places:places.map(p=>p.mine),...(probe&&{probe})};},
      results:()=>run.prober?.results()||{}});
    let peer=null;
    for(const until=Date.now()+(back?BACK_MS:0);!peer;){
      try{peer=await attempt();}
      catch(e){if(run.cancelled)return;if(!e.away||Date.now()>=until)throw e;await new Promise(r=>setTimeout(r,1000));if(run.cancelled)return;}
    }
    run.prober?.close();
    if(run.cancelled)return;
    state={phase:'joining'};
    const now=Math.floor(Date.now()/1000);
    const {session}=peer.links[0];
    if(session.expires<=now||session.expires>now+24*3600)
      throw Error('The clocks on the two PCs are hours apart. Set both to the right time and try again.');
    await startGroup(run,session,peer,places);
  });
  /** After a match: the lobby it came from, with the same code. */
  function again(){
    if(!party)stop();
    else if(party.code)join(party.code,true);
    else hostGroup(party);
  }

  const files=new Map();
  for(const f of ['index.html',...fs.readdirSync(path.join(game,'multiplayer')).filter(f=>/\.js$/.test(f)&&!/\.test\./.test(f)).map(f=>'multiplayer/'+f)])
    files.set('/'+f,()=>fs.readFileSync(path.join(game,f)));
  for(const dir of ['vendor','assets','audio'])for(const e of fs.readdirSync(path.join(game,dir),{recursive:true,withFileTypes:true}))if(e.isFile()){
    const from=path.join(e.parentPath,e.name);files.set('/'+path.relative(game,from).split(path.sep).join('/'),()=>fs.readFileSync(from));}
  // With the key to this app's progress, and the copy of three.js in the app, so a match doesn't need the internet.
  files.set('/index.html',()=>{const html=fs.readFileSync(path.join(game,'index.html'),'utf8').replace('name="ironhold-app" content=""',`name="ironhold-app" content="${apiToken}"`);
    return three?html.replaceAll(THREE.url,'/'+THREE.path):html;});
  if(three)files.set('/'+THREE.path,()=>fs.readFileSync(three));
  const server=http.createServer((req,res)=>{
    const reply=(code,type,body)=>{res.writeHead(code,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY'});res.end(body);};
    const json=(code,v)=>reply(code,'application/json',JSON.stringify(v));
    // Only pages opened from this address, so another website can't reach in.
    if(req.headers.host!==`127.0.0.1:${port}`){reply(403,'text/plain','');return;}
    const {pathname}=new URL(req.url,'http://127.0.0.1');
    if(pathname.startsWith('/api/')){
      if(req.headers['x-ironhold']!==apiToken){json(403,{});return;}
      if(req.method==='GET'&&pathname==='/api/state'){json(200,state);return;}
      if(req.method==='GET'&&pathname==='/api/progress'){json(200,progress.read());return;}
      if(req.method!=='POST'){json(405,{});return;}
      let body='';req.setEncoding('utf8');
      req.on('data',d=>{body+=d;if(body.length>1000)req.destroy();});
      req.on('end',()=>{let v;try{v=JSON.parse(body||'{}');}catch{json(400,{});return;}
        if(pathname==='/api/progress'){const p=progress.add(v);json(p?200:400,p||{});return;}
        if(pathname==='/api/lobby'&&pairing.lobbyMode(v.game)&&[null,undefined,'easy','regular','hard'].includes(v.bots))hostGroup({game:v.game,bots:v.bots||null,map:v.map,level:v.level});
        else if(pathname==='/api/game')change(v);
        else if(pathname==='/api/again')again();
        else if(pathname==='/api/bots'){if(current?.lobby){current.lobby.setBots(v.bots||null);party.bots=v.bots||null;}}
        else if(pathname==='/api/partner')current?.lobby?.setPartner(v.id);
        else if(pathname==='/api/team')current?.lobby?.setTeam(v.id,v.side);
        else if(pathname==='/api/start')current?.go?.();
        else if(pathname==='/api/join')join(v.code);
        else if(pathname==='/api/stop'){party=null;stop();}
        else{json(404,{});return;}
        json(200,state);});
      return;
    }
    if(req.method!=='GET'){reply(405,'text/plain','');return;}
    if(pathname==='/'){reply(200,TYPES['.html'],page.replace('__TOKEN__',apiToken).replace('__BUILD__',build).replace('__LOG__',logFile.replace(/&/g,'&amp;').replace(/</g,'&lt;')));return;}
    const file=files.get(pathname);
    if(!file){reply(404,'text/plain','Not found');return;}
    try{reply(200,TYPES[path.extname(pathname)]||'application/octet-stream',file());}catch{reply(500,'text/plain','');}
  });
  for(let tries=5;;){ // another copy that starts at the same moment may take the port first
    port=await freePort(8123);
    try{await new Promise((a,b)=>{server.once('error',b);server.listen(port,'127.0.0.1',()=>{server.off('error',b);a();});});break;}
    catch(e){if(e.code!=='EADDRINUSE'||!--tries)throw e;}
  }
  return {url:`http://127.0.0.1:${port}/`,logFile,state:()=>state,
    close(){stop();server.close();server.closeAllConnections();try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}};
}

/** Running from the repository instead of a packaged app. */
function fromRepository(){
  const root=path.resolve(__dirname,'..'),{GAME}=require('./files.cjs');
  const name='ironhold-moq-driver'+(process.platform==='win32'?'.exe':'');
  const driver=process.env.IRONHOLD_MOQ_DRIVER||path.join(root,'turbo-kart-main/target/release',name);
  if(!fs.existsSync(driver))throw Error(`Network driver missing: ${driver}\nBuild it with RUN_NATIVE_MOQ_LOOPBACK_LINUX.sh`);
  return {game:path.join(root,GAME),driver,build:fingerprint(sourceFiles(root).map(f=>({path:f.path,data:fs.readFileSync(f.from)}))),
    data:path.join(os.tmpdir(),'ironhold-dev')};
}
async function main(options){
  if(process.env.IRONHOLD_RUN==='sidecar'){runSidecar();return;}
  try{
    const opt=options||fromRepository();
    const three=path.join(path.dirname(opt.game),THREE.path);
    const app=await createApp({...opt,three:fs.existsSync(three)?three:null,log:m=>console.log(m)});
    const quit=()=>{app.close();setTimeout(()=>process.exit(0),300);};
    for(const s of ['SIGINT','SIGTERM','SIGHUP'])process.on(s,quit);
    console.log(`\n  OPERATION IRONHOLD  playtest ${opt.build}\n\n  Open this in a browser on this PC:  ${app.url}\n\n  Keep this window open while you play. Close it to stop.\n`);
    if(!process.argv.includes('--no-browser'))openBrowser(app.url);
  }catch(e){
    console.error('\nIronhold could not start:\n'+e.message);process.exitCode=1;
    if(process.platform==='win32'&&options)setTimeout(()=>{},120000); // keep the window readable
  }
}
module.exports={main,createApp,addresses,fromRepository};
if(require.main===module)main();
