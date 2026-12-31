'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Outbox,Inbox,REPEAT}=require('./shot-repeat.js'),{DuoHost}=require('./duo-core.js');
const {validateMessage}=require('../network/game-wire.cjs');
const input=seq=>({seq,forward:1,strafe:0,yaw:seq*.03,pitch:0,sprint:false,crouch:false,jump:false,reload:false,jumpPress:0,reloadPress:0,weapon:0,ads:false});
const shot=(seq,after)=>({seq,after,weapon:'rifle',aim:{x:0,y:0,z:-1}});
test('a shot rides along in the next few input packets, then stops',()=>{
  const o=new Outbox();o.packet(input(1));o.fired(shot(1,1));
  const sent=[];for(let i=2;i<10;i++)sent.push((o.packet(input(i)).shots||[]).length);
  assert.deepEqual(sent,[1,1,1,1,0,0,0,0]);
});
test('every packet passes the network checks, also while firing quickly',()=>{
  const o=new Outbox();for(let i=1;i<40;i++){if(i>2)o.fired(shot(i,i-1));
    const m={type:'input',role:'client',room:'r1',mode:'pvp',matchId:'m1',...o.packet(input(i))};
    assert.ok(validateMessage(m,'client'),`packet ${i}`);assert.ok((m.shots||[]).length<=REPEAT.maxShots);}
});
test('the host fires each shot once however many copies arrive, in any order',()=>{
  const inbox=new Inbox(),fired=[];for(const s of [1,1,3,2,1,3,2,4,4])if(inbox.isNew(s))fired.push(s);
  assert.deepEqual(fired,[1,3,2,4]);assert.equal(inbox.isNew(-1),false);assert.equal(inbox.isNew('5'),false);
  inbox.clear();assert.equal(inbox.isNew(1),true);
});
test('losing two packets in a row costs no shot and changes no movement',()=>{
  const env={mode:'pvp',bufferInputs:true,move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0};
  const play=lose=>{const h=new DuoHost(env),o=new Outbox(),inbox=new Inbox(),shots=[];h.startImmediately();
    for(let i=1;i<=120;i++){if(i%10===4)o.fired(shot(i,i-1));const m=o.packet(input(i));
      if(!lose||(i%12!==5&&i%12!==6)){for(const c of m.prev||[])h.accept(c,'p2');h.accept(m.input,'p2');
        for(const s of m.shots||[])if(inbox.isNew(s.seq))shots.push(s.seq);}
      h.step();}
    for(let i=0;i<10;i++)h.step();return {x:h.players.p2.x,z:h.players.p2.z,seq:h.lastConsumedSeq.p2,shots};};
  const a=play(false),b=play(true);assert.equal(b.seq,a.seq);assert.deepEqual(b.shots,a.shots);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.15,`${a.x-b.x} ${a.z-b.z}`);
});
test('the game page repeats shots and lets each one through once',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  assert.match(html,/send\('input',\{\.\.\.outbox\.packet\(input\),matchId\}\)/);
  assert.match(html,/outbox\.clear\(\);localView/);
  const hostMatch=fs.readFileSync(path.join(__dirname,'host-match.js'),'utf8');
  assert.equal(hostMatch.match(/shotQueue\.push\(\{id:from/g).length,1);
  assert.match(hostMatch,/!this\.shotInbox\[from\]\.isNew\(m\.seq\)\)return;/);
});
