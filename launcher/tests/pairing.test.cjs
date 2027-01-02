'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const p=require('../pairing.cjs'),{isLocal,whyNotHost,withoutAddresses}=require('../home-network.cjs');
const ID=c=>c.repeat(64),session={id:'abc',room:'match-1',mode:'pvp',rules:'gungame',expires:2000000000};
const setup=async(over={})=>{const secret=p.newSecret();
  const h=p.hostPairing({secret,build:'b1',session,mine:{endpointId:ID('a'),udpPort:47443},port:0,bind:'127.0.0.1',...over});
  return {h,secret,port:await h.listening,code:p.makeCode('127.0.0.1',secret)};};
const mine={endpointId:ID('b'),udpPort:47444};

test('a code survives being typed carelessly, and a typo is caught',()=>{
  for(let i=0;i<200;i++){const s=p.newSecret(),ip=`192.168.${i}.${255-i}`,c=p.makeCode(ip,s);
    assert.match(c,/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    const back=p.readCode(' '+c.toLowerCase().replaceAll('-',' ').replaceAll('0','o').replaceAll('1','l'));
    assert.equal(back.ip,ip);assert.deepEqual(back.secret,s);}
  for(const bad of ['','ABCD',undefined,'UUUU-UUUU-UUUU-UUUU'])assert.throws(()=>p.readCode(bad),/not right/);
});
test('both sides end up with the other one\'s details',async()=>{
  const {h,port,code}=await setup();
  const got=await p.joinPairing({code,build:'b1',mine,port});
  assert.deepEqual(got,{ip:'127.0.0.1',local:'127.0.0.1',session,endpointId:ID('a'),udpPort:47443});
  assert.deepEqual(await h.done,{ip:'127.0.0.1',local:'127.0.0.1',...mine});
});
test('a code never holds an internet address, and one that does is refused',()=>{
  for(const ip of ['192.168.0.9','10.1.2.3','172.31.0.1','100.100.1.1','25.3.4.5','26.3.4.5'])assert.equal(p.readCode(p.makeCode(ip,p.newSecret())).ip,ip);
  for(const ip of ['8.8.8.8','172.32.0.1','100.128.0.1','192.169.0.1','2001:db8::1'])assert.equal(isLocal(ip),false,ip);
  assert.throws(()=>p.makeCode('8.8.8.8',p.newSecret()),/internet address/);
  const crypto=require('node:crypto'),body=Buffer.from([8,8,8,8,1,2,3,4,5]);let bits=0n,code='';
  for(const b of [...body,crypto.createHash('sha256').update(body).digest()[0]])bits=bits<<8n|BigInt(b);
  for(let i=0;i<16;i++){code='0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Number(bits&31n)]+code;bits>>=5n;}
  assert.throws(()=>p.readCode(code),/same home network/);
});
test('a host without a router is told what to do instead',()=>{
  assert.match(whyNotHost([{name:'eth0',ip:'8.8.8.8'}]),/without a router.*same router.*Game Hub/);
  assert.match(whyNotHost([]),/not connected/);
});
test('the log says nothing about where the players are',()=>{
  assert.equal(withoutAddresses('dial 192.168.1.20:47443 and [2001:db8::1]:5000 failed'),'dial (address) and (address) failed');
  assert.equal(withoutAddresses('ws://127.0.0.1:9564/game on win32 10.0.22631, peers [0], 12:30:45'),'ws://127.0.0.1:9564/game on win32 10.0.22631, peers [0], 12:30:45');
});
test('a wrong secret and a different version are refused, and the right code still works',async()=>{
  const {h,port,code}=await setup();
  await assert.rejects(p.joinPairing({code:p.makeCode('127.0.0.1',p.newSecret()),build:'b1',mine,port}),/did not accept/);
  await assert.rejects(p.joinPairing({code,build:'b2',mine,port}),/different versions/);
  await p.joinPairing({code,build:'b1',mine,port});await h.done;
});
test('repeated guesses close the host',async()=>{
  const {h,port}=await setup();
  for(let i=0;i<10;i++)await assert.rejects(p.joinPairing({code:p.makeCode('127.0.0.1',p.newSecret()),build:'b1',mine,port}));
  await assert.rejects(h.done,/Too many/);
});
test('a joiner rejects a host that does not know the code',async()=>{
  const s=net.createServer(c=>{c.write(JSON.stringify({kind:'ironhold-pair-v1',nonce:'00'})+'\n');
    c.once('data',()=>c.write(JSON.stringify({session,endpointId:ID('c'),udpPort:47443,mac:'0'.repeat(64)})+'\n'));});
  await new Promise(r=>s.listen(0,'127.0.0.1',r));
  await assert.rejects(p.joinPairing({code:p.makeCode('127.0.0.1',p.newSecret()),build:'b1',mine,port:s.address().port}),/could not be verified/);
  s.close();
});

/* Three or four players. */
const PORTS=[47443,47453,47463],FOUR_PLACES=PORTS.map((udpPort,i)=>({endpointId:ID('def'[i]),udpPort}));
const places=FOUR_PLACES,own=(c,n=3)=>Array.from({length:n},(_,i)=>({endpointId:(c+i).repeat(32),udpPort:47443+i*10}));
const until=async(f,what)=>{for(let i=0;i<600;i++){if(f())return;await new Promise(r=>setTimeout(r,10));}throw Error('never happened: '+what);};
async function lobby(game,bots=null,places=FOUR_PLACES){
  const secret=p.newSecret(),seen=[];
  const h=p.hostLobby({secret,build:'b1',room:'match-1',expires:2000000000,game,bots,mine:places,probe:47473,changed:v=>seen.push(v),port:0,bind:'127.0.0.1'});
  const port=await h.listening,code=p.makeCode('127.0.0.1',secret);
  const join=(c,quiet)=>{const stop=new AbortController(),j={views:[],stop:()=>stop.abort(),places:own(c,places.length)};j.mine=j.places[0];
    j.done=p.joinPairing({code,build:'b1',mine:j.mine,port,signal:stop.signal,onLobby:v=>j.views.push(v),results:()=>j.results||{},
      details:async()=>quiet?{}:{places:j.places,probe:47473}});j.done.catch(()=>{});
    j.in=until(()=>j.views.length,'joining').then(()=>j);return j.in;};
  return {h,port,code,join,seen,last:()=>seen.at(-1)};
}
test('four players join with one code, and each gets their own link to the host',async()=>{
  const l=await lobby('teams'),js=[];
  for(const c of ['1','2','3']){assert.equal(l.h.start(),null);js.push(await l.join(c));}
  await until(()=>js.every(j=>j.views.at(-1).players.length===4&&j.views.at(-1).set),'everyone sees everyone');
  assert.deepEqual(js.map(j=>j.views.at(-1).you),['p2','p3','p4']);
  assert.deepEqual(l.last().teams,{p1:0,p2:1,p3:0,p4:1});
  l.h.setPartner('p4');await until(()=>js.every(j=>j.views.at(-1).teams.p4===0),'the new teams');
  await assert.rejects(p.joinPairing({code:l.code,build:'b1',mine:{endpointId:ID('9'),udpPort:47444},port:l.port}),/already full/);
  const go=l.h.start(),got=await Promise.all(js.map(j=>j.done));
  assert.deepEqual(go.teams,{p1:0,p2:1,p3:1,p4:0});
  // Every pair shares one session that nobody else has, and each has the other's details for it.
  const all=[{you:'p1',...go},...got],sessions=new Set();
  for(const a of all){assert.deepEqual([a.players,a.teams,a.order],[go.players,go.teams,go.players]);assert.equal(a.links.length,3);
    for(const l of a.links){const back=all.find(b=>b.you===l.id).links.find(x=>x.id===a.you);sessions.add(l.session.id);
      assert.deepEqual(l.session,back.session);assert.deepEqual(l.peer,{ip:'127.0.0.1',...back.mine});assert.notEqual(l.role,back.role);assert.equal(l.local,'127.0.0.1');}}
  assert.equal(sessions.size,6);
  assert.equal(l.h.start(),null);
});
test('when a player leaves, those behind move up and the place is free again',async()=>{
  const l=await lobby('ffa'),a=await l.join('1'),b=await l.join('2');
  l.h.setPartner('p3');assert.equal(l.last().teams,null);
  a.stop();await assert.rejects(a.done,/Cancelled/);
  await until(()=>b.views.at(-1).you==='p2','moving up');assert.equal(l.h.start(),null);
  await l.join('3');await until(()=>l.last().players.length===3&&l.last().set,'the new player');
  const go=l.h.start();assert.equal((await b.done).you,'p2');assert.equal(go.links.length,2);assert.equal(go.teams,null);
});
test('the best connected player is put first, and nobody can start before everyone is known',async()=>{
  const l=await lobby('ffa'),a=await l.join('1'),slow=await l.join('2',true);
  await until(()=>l.last().players.length===3,'three players');await new Promise(r=>setTimeout(r,50));
  assert.equal(l.last().set,false);assert.deepEqual(l.last().joined,['p1','p2'],'the slow one is still connecting');assert.equal(l.h.start(),null);slow.stop();
  const b=await l.join('3');await until(()=>l.last().set,'everyone known');
  a.results={[places[0].endpointId]:2,[b.mine.endpointId]:3};b.results={[places[0].endpointId]:40};
  await until(()=>l.last().measured&&b.views.at(-1).order[0]==='p2','measuring');
  const go=l.h.start();assert.deepEqual(go.order,['p2','p1','p3']);assert.deepEqual((await b.done).order,go.order);
});
test('players in the lobby hear when the host gives up',async()=>{
  const l=await lobby('teams'),a=await l.join('1');l.h.close();await assert.rejects(a.done,/closed the match/);
});
test('a player who sends a line they did not sign is taken off the list',async()=>{
  const l=await lobby('teams');await l.join('1');
  // A joiner that proves the code, then sends something it did not sign.
  const crypto=require('node:crypto'),key=crypto.scryptSync(p.readCode(l.code).secret,'ironhold-pair-v1',32,{N:1<<15,r:8,p:1,maxmem:64<<20});
  const s=net.connect({host:'127.0.0.1',port:l.port}),me={endpointId:ID('5'),udpPort:47444};let closed=false;s.on('close',()=>{closed=true;}).on('error',()=>{});
  const {nonce}=JSON.parse(await new Promise(r=>s.once('data',d=>r(String(d)))));
  s.write(JSON.stringify({build:'b1',nonce:'ab',...me,mac:crypto.createHmac('sha256',key).update(JSON.stringify(['join',nonce,'ab','b1',me.endpointId,me.udpPort])).digest('hex')})+'\n');
  await until(()=>l.last().players.length===3,'joining');
  s.write(JSON.stringify({n:1,mac:'0'.repeat(64)})+'\n');await until(()=>closed&&l.last().players.length===2,'removal');l.h.close();
});

test('bots take the empty places until people come, and need no link of their own',async()=>{
  const l=await lobby('teams','hard'),a=await l.join('1');await until(()=>l.last().set,'everyone known');
  assert.deepEqual([l.last().players,l.last().bots,l.last().least],[['p1','p2'],['p3','p4'],1]);
  assert.deepEqual(l.last().teams,{p1:0,p2:0,p3:1,p4:1},'the two people together');
  l.h.setPartner('bot');assert.deepEqual(l.last().teams,{p1:0,p2:1,p3:0,p4:1});
  const b=await l.join('2');await until(()=>l.last().set&&b.views.at(-1).bots.length===1,'one bot fewer');
  assert.deepEqual(l.last().teams,{p1:0,p2:1,p3:1,p4:0},'still a bot');
  l.h.setBots(null);assert.equal(l.h.start(),null);l.h.setBots('rubbish');assert.equal(l.last().skill,null);l.h.setBots('easy');
  const go=l.h.start(),got=await Promise.all([a.done,b.done]);
  assert.deepEqual([go.bots,go.skill,go.order,go.links.length],[['p4'],'easy',['p1','p2','p3'],2]);
  for(const g of got)assert.deepEqual([g.players,g.bots,g.skill,g.teams,g.order,g.links.length],[go.players,['p4'],'easy',go.teams,go.order,2]);
});
test('with bots the host can start alone, and without them cannot',async()=>{
  const l=await lobby('ffa');assert.equal(l.h.start(),null);l.h.setBots('regular');
  const go=l.h.start();assert.deepEqual([go.bots,go.links,go.teams],[['p2','p3','p4'],[],null]);
});
test('gun game starts with two people and no bots, hosted by whoever made the lobby',async()=>{
  const l=await lobby('gungame'),a=await l.join('1');await until(()=>l.last().set,'everyone known');
  assert.deepEqual([l.last().least,l.last().order,l.last().measured],[2,['p1','p2'],false]);
  const go=l.h.start(),got=await a.done;
  assert.deepEqual([go.players,go.bots,got.players,got.order],[['p1','p2'],[],['p1','p2'],['p1','p2']]);
  assert.deepEqual([go.links[0].role,got.links[0].role,got.links[0].session.rules],['host','client','gungame']);assert.deepEqual(go.links[0].session,got.links[0].session);
  const three=await lobby('ffa');await three.join('1');await until(()=>three.last().players.length===2,'joining');assert.equal(three.h.start(),null,'the others still need three');three.h.close();
});

test('the host changes the game while people wait, and everyone sees it and plays it',async()=>{
  const l=await lobby('pvp','hard',own('a',7)),a=await l.join('1');await until(()=>l.last().set,'everyone known');
  assert.deepEqual([l.last().most,l.last().skill,l.last().teams],[2,null,null]);
  await assert.rejects(p.joinPairing({code:l.code,build:'b1',mine:{endpointId:ID('9'),udpPort:47444},port:l.port}),/already full.*more players/);
  assert.equal(l.h.setGame('teams','depot-match-2'),true);
  await until(()=>a.views.at(-1).game==='teams','the new game');
  assert.deepEqual([a.views.at(-1).map,a.views.at(-1).most,a.views.at(-1).bots,a.views.at(-1).skill],['depot',4,['p3','p4'],'hard'],'bots as chosen before');
  await l.join('2');await until(()=>l.last().set&&l.last().players.length===3,'a third');
  for(const small of ['pvp','coop','rubbish'])assert.equal(l.h.setGame(small,'match-3'),false,small);
  assert.equal(l.last().game,'teams');
  l.h.setGame('raid','hard-match-4');assert.deepEqual([l.last().level,l.last().least,l.last().teams,l.last().skill],['hard',1,null,null]);
  const go=l.h.start(),got=await a.done;
  assert.deepEqual([go.game,go.room,got.game,got.links[0].session.room,got.links[0].session.mode,got.links[0].session.rules],['raid','hard-match-4','raid','hard-match-4','coop','raid']);
  assert.equal(l.h.setGame('ffa','match-5'),false,'too late');
});
test('co-op starts from the lobby as a pair',async()=>{
  const l=await lobby('coop'),a=await l.join('1');await until(()=>l.last().set,'everyone known');
  const go=l.h.start(),got=await a.done;
  assert.deepEqual([go.links[0].role,got.links[0].role,got.links[0].session.mode,got.links[0].session.rules],['host','client','coop','duel']);
});
test('someone coming back to a lobby is told apart when its host is not there yet',async()=>{
  const l=await lobby('pvp');l.h.close();
  await assert.rejects(p.joinPairing({code:l.code,build:'b1',mine,port:l.port}),e=>e.away===true);
  const m=await lobby('pvp');await assert.rejects(p.joinPairing({code:l.code,build:'b1',mine,port:m.port}),e=>!e.away&&/did not accept/.test(e.message));m.h.close();
});

/* Eight players. */
const SEVEN=own('a',7);
test('eight players join with one code in two teams of four, and every pair gets a link',async()=>{
  const l=await lobby('charge',null,SEVEN),js=[];for(const c of ['1','2','3','4','5','6','7'])js.push(await l.join(c));
  await until(()=>js.every(j=>j.views.at(-1).players.length===8&&j.views.at(-1).set),'everyone sees everyone');
  const sides=t=>Object.values(t).join('');assert.equal(sides(l.last().teams),'00110101');
  // Into a full team: the last to join it makes room.
  l.h.setTeam('p3',0);assert.equal(sides(l.last().teams),'00010111');l.h.setTeam('p1',1);l.h.setTeam('p9',1);assert.equal(sides(l.last().teams),'00010111');
  const go=l.h.start(),got=await Promise.all(js.map(j=>j.done)),all=[{you:'p1',...go},...got],sessions=new Set();
  for(const a of all){assert.equal(a.links.length,7);assert.deepEqual(a.teams,go.teams);
    for(const x of a.links){const back=all.find(b=>b.you===x.id).links.find(y=>y.id===a.you);sessions.add(x.session.id);assert.deepEqual(x.peer,{ip:'127.0.0.1',...back.mine});}}
  assert.equal(sessions.size,28);
});
test('bots fill both teams up to four, and the host chooses who plays with whom',async()=>{
  const l=await lobby('charge','easy',SEVEN),a=await l.join('1');await until(()=>l.last().set,'everyone known');
  const sides=()=>Object.values(l.last().teams).join('');
  assert.deepEqual([l.last().most,l.last().bots.length,sides()],[8,6,'00001111'],'two people start together');
  l.h.setTeam('p2',1);assert.equal(sides(),'01000111');l.h.setTeam('p2',0);assert.equal(sides(),'00001111');
  await l.join('2');await until(()=>l.last().players.length===3,'the third');assert.equal(sides(),'00100111');
  l.h.setTeam('p3',0);l.h.setBots(null);assert.equal(sides(),'001','somebody has to be on the other side');assert.equal(l.h.start(),null,'four are needed without bots');
  l.h.setBots('hard');await until(()=>l.last().set,'ready');const go=l.h.start(),got=await a.done;
  assert.deepEqual([got.players.length,got.bots.length,got.links.length,got.teams],[8,5,2,go.teams]);
});
