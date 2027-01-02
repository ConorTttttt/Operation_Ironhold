'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),zlib=require('node:zlib');
const {pack,unpack}=require('./compact-wire.cjs'),{seal,unseal}=require('./moq/contract.cjs'),{encode,parse}=require('./game-wire.cjs');
const {DuoHost}=require('../multiplayer/duo-core.js'),{compact}=require('../multiplayer/net-snapshot.js');
const json=x=>JSON.parse(JSON.stringify(x)),head=(type,role,mode='coop')=>({type,role,room:'r1',mode});
const command=(seq,x={})=>({seq,forward:1,strafe:-1,yaw:-12.345678901234,pitch:.123456789,sprint:true,crouch:false,jump:false,reload:false,jumpPress:2,reloadPress:1,throwPress:3,knifePress:seq%5,take:seq%3?0:seq,weapon:1,ads:true,heal:true,use:false,...x});
function snapshot({mode='coop',enemies=10,change=()=>{},broken,items}={}){
 const h=new DuoHost({mode,move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0});h.startImmediately();
 for(let i=1;i<200;i++){h.accept(command(i,{jump:i%40===0,yaw:i*.013}),'p2');h.accept(command(i,{yaw:-i*.021,crouch:i%50>40}),'p1');h.step();}
 change(h);const {remote,...world}=h.snapshot();
 return {...head('snapshot','host',mode),snapshot:json(compact({...world,ackSeq:h.lastConsumedSeq.p2,matchRevision:3,time:h.matchTicks/60,kills:2,
  ai:Array.from({length:enemies},(_,i)=>({x:Math.sin(i*1.13)*28.1523,y:i%3?0:4.42,z:Math.cos(i*1.9)*25.138,yaw:i*1.7-6,hp:i?63.4:0,dead:!i})),
  matchId:'0f8fad5b-d9cb-469f-a165-70867728950e',over:false,win:false,...(items?{items}:{}),...(broken?{broken}:{})},{exactPlayer:'p2'}))};
}
const size=m=>zlib.deflateSync(JSON.stringify({...seal(m,m.role,'r1',m.mode),session_id:'a'.repeat(32)}),{level:1}).length;
const plain=m=>{const p=seal(m,m.role,'r1',m.mode);p.payload=encode(m,m.role);return zlib.deflateSync(JSON.stringify({...p,session_id:'a'.repeat(32)}),{level:1}).length;};
const cases={
 'co-op':{}, 'player versus player':{mode:'pvp',enemies:0},
 'climbing':{change:h=>Object.assign(h.players.p2,{mantleT:.12,mantleDur:.4,mantleFrom:{x:1.23456,y:0,z:-2},mantleTo:{x:1.5,y:1.1,z:-2.6}})},
 'protected':{mode:'pvp',enemies:0,change:h=>{h.players.p1.shield={until:320,yaw:-2.35619};h.players.p2.shield={until:4000,yaw:0};}},
 'throwing and healing':{mode:'pvp',enemies:0,change:h=>{Object.assign(h.players.p1,{gear:1,grenades:0,throwAt:215,healT:0});Object.assign(h.players.p2,{grenades:3,medkits:1,healT:122});},
  items:[{id:7,kind:0,off:false,at:300,x:-29.41,y:3.07,z:.01},{id:8,kind:1,off:true,at:160,x:12.5,y:.06,z:-7.33}]},
 'broken glass and barrels':{broken:'01f300ff'},
 'stabbing':{mode:'pvp',enemies:0,change:h=>{h.players.p1.knifeAt=207;h.players.p2.blade=true;}},
 'every choice at once':{mode:'pvp',enemies:0,change:h=>{for(const p of Object.values(h.players))Object.assign(p,{guns:[4,5,6,8],kit:[66,33,96,64],skins:[1,10,0,7],gear:1,grenades:1,throwAt:215,healT:122});}},
 'guns on the ground and a borrowed one':{mode:'pvp',enemies:0,change:h=>{
  for(let i=0;i<8;i++)h.leaveGun({gun:i,kit:0,skin:i%3,mag:i,reserve:40+i},{x:i*3.17,y:3.07,z:-i*2.29},i%2===0);
  Object.assign(h.players.p2,{guns:[4,1,2,3],own:{guns:[0,1,2,3],kit:[66,0,0,0],skins:[1,0,0,0]}});}},
 'dead, reloading and finished':{change:h=>{Object.assign(h.players.p1,{alive:false,hp:0,armor:12.5,respawnAt:400});Object.assign(h.players.p2,{reloadUntil:330,reloadWeapon:1,lifeId:4,deaths:4});h.finish('timeout');}},
};
for(const [name,options] of Object.entries(cases))test(`a ${name} snapshot is packed and arrives unchanged`,()=>{
 const m=snapshot(options),p=pack(m);assert.equal(typeof p.b,'string','should not fall back to JSON');if(/ground/.test(name))assert.equal(m.snapshot.drops.length,8);
 assert.deepStrictEqual(unpack(json(p)),m);
 assert.deepStrictEqual(unseal(json(seal(m,'host','r1',m.mode)),'host','r1',m.mode),m);
});
test('an input with repeated inputs and shots is packed and arrives unchanged',()=>{
 const aim={x:.6,y:0,z:-.8},m={...head('input','client'),matchId:'m1',input:command(9),prev:[command(7),command(8)],shots:[{seq:3,after:7,weapon:'sniper',aim},{seq:4,after:8,weapon:'rifle',aim,view:1234.567},{seq:5,after:8,weapon:'rifle',aim,view:0}]};
 assert.equal(typeof pack(m).b,'string');assert.deepStrictEqual(unseal(json(seal(m,'client','r1','coop')),'client','r1','coop'),m);
});
test('snapshots are much smaller on the wire',t=>{
 for(const name of ['co-op','player versus player']){const m=snapshot(cases[name]);t.diagnostic(`${name}: ${plain(m)} -> ${size(m)} bytes`);
  assert.ok(size(m)<plain(m)*.75,`${plain(m)} -> ${size(m)}`);}
 const i={...head('input','client'),matchId:'0f8fad5b-d9cb-469f-a165-70867728950e',input:command(900),prev:[command(898),command(899)]};
 t.diagnostic(`input with two repeats: ${plain(i)} -> ${size(i)} bytes`);
});
test('anything the format has no place for goes as plain JSON instead of being dropped',()=>{
 const m=snapshot();m.snapshot.newField=5;assert.equal(pack(m),m);
 assert.deepStrictEqual(unseal(json(seal(m,'host','r1','coop')),'host','r1','coop'),m);
 const old={...head('input','client'),matchId:'m1',input:{seq:1,forward:1,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false}};
 assert.equal(pack(old),old);
});
test('damaged packed messages are refused, not thrown or half read',()=>{
 const p=pack(snapshot()),raw=Buffer.from(p.b,'base64');
 for(let n=0;n<raw.length;n++)assert.equal(unpack({...p,b:raw.subarray(0,n).toString('base64')}),null);
 for(let i=0;i<raw.length*8;i++){const b=Buffer.from(raw);b[i>>3]^=1<<(i&7);
  assert.doesNotThrow(()=>parse(JSON.stringify({...p,b:b.toString('base64')}),'host','r1','coop'));}
 assert.equal(parse(JSON.stringify({...p,role:'client'}),'host','r1','coop'),null);
});
test('repeats that could cheat or flood are rejected',()=>{
 const m=(x)=>parse(JSON.stringify({...head('input','client'),matchId:'m1',input:command(9),...x}),'client','r1','coop');
 const s={seq:1,after:5,weapon:'rifle',aim:{x:0,y:0,z:-1}};assert.ok(m({prev:[command(8)],shots:[s]}));
 assert.equal(m({prev:[command(9)]}),null);assert.equal(m({prev:[5,6,7,8].map(n=>command(n))}),null);
 assert.equal(m({prev:'x'}),null);assert.equal(m({shots:Array(5).fill(s)}),null);
 assert.equal(m({shots:[{...s,after:10}]}),null);assert.ok(m({shots:[{...s,view:3.5}]}));
 for(const view of [-1,'3',null,1e300])assert.equal(m({shots:[{...s,view}]}),null);assert.equal(m({shots:[{...s,extra:1}]}),null);assert.equal(m({shots:[{...s,aim:{x:9,y:0,z:0}}]}),null);
});
