'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {DuoHost,validateInput}=require('./duo-core.js');
const {encode,parse}=require('../network/game-wire.cjs');
const map={move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0};
const cmd=(seq,extra={})=>({seq,forward:0,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false,...extra});
const match=()=>new DuoHost({mode:'pvp',...map});
test('both players require explicit readiness before countdown and match start',()=>{
 const h=match();for(let i=0;i<200;i++)h.step();a.equal(h.state,'lobby');
 h.setReady('p1');for(let i=0;i<60;i++)h.step();a.equal(h.state,'lobby');
 h.setReady('p2');a.equal(h.state,'countdown');
 for(let i=0;i<120;i++)h.step();a.equal(h.state,'playing');
});
test('all four weapons validate as authoritative requests and reject bogus slots',()=>{
 for(let weapon=0;weapon<4;weapon++)a.equal(validateInput(cmd(1,{weapon})),true);
 for(let weapon of [-1,4,NaN,'sniper',1.5])a.equal(validateInput(cmd(1,{weapon})),false);
});
test('weapon state is per player and per weapon, switching cannot create ammo',()=>{
 const h=match();h.startImmediately();
 h.players.p2.mag=10;h.accept(cmd(1,{weapon:1}),'p2');h.step();
 a.equal(h.players.p2.weapon,1);a.equal(h.players.p2.mag,8);
 a.equal(h.players.p2.inventory[0].mag,10);
 h.accept(cmd(2,{weapon:2}),'p2');h.step();a.equal(h.players.p2.mag,15);
 h.accept(cmd(3,{weapon:0}),'p2');h.step();a.equal(h.players.p2.mag,10);
 a.equal(h.players.p1.weapon,0);a.equal(h.players.p1.mag,30);
});
test('reload does not instantly refill and cancelled reload cannot duplicate ammo',()=>{
 const h=match();h.startImmediately();let seq=0;
 h.players.p2.mag=2;
 h.accept(cmd(++seq,{reload:true}),'p2');h.step();
 a.equal(h.players.p2.reloadUntil>0,true);a.equal(h.players.p2.mag,2);
 h.accept(cmd(++seq,{weapon:1}),'p2');h.step();
 a.equal(h.players.p2.reloadUntil,0);
 h.accept(cmd(++seq,{weapon:0}),'p2');h.step();
 a.equal(h.players.p2.mag,2);a.equal(h.players.p2.reserve,210);
 // Wait until weapon draw completes, then finish a normal timed reload.
 for(let i=0;i<52;i++)h.step();
 h.accept(cmd(++seq,{reload:true}),'p2');h.step();
 for(let i=0;i<130;i++)h.step();
 a.equal(h.players.p2.mag,30);a.equal(h.players.p2.reserve,182);
});
test('wire accepts selected weapon but refuses forged world state or weapon',()=>{
 const base={type:'input',role:'client',room:'abc',mode:'pvp',matchId:'match1',input:cmd(1,{weapon:3})};
 a.equal(parse(encode(base,'client'),'client','abc','pvp').input.weapon,3);
 a.throws(()=>encode({...base,input:cmd(2,{weapon:7})},'client'));
 a.throws(()=>encode({...base,input:cmd(2,{damage:100})},'client'));
 a.equal(parse(encode({type:'shot',role:'client',room:'abc',mode:'pvp',matchId:'match1',seq:7,weapon:'sniper'},'client'),'client','abc','pvp').weapon,'sniper');
});
test('Ironhold UI has no legacy multiplayer weapon block, running step is independent of paused presentation',()=>{
 const s=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 a.doesNotMatch(s,/if\s*\(\s*!G\.running\s*\|\|\s*localMP\s*\)\s*return/);
 a.doesNotMatch(s,/if\(localMP\s*&&\s*\['Digit2'/);
 a.match(s,/if\(localMP && G\.started && !G\.over\)\{localMP\.step\(dt\);localMP\.presentation\(now\);\}/);
 a.match(s,/\bid:'mpReady'|id="mpReady"/);
 a.match(s,/REQUIRES VERIFIED NATIVE DRIVER/);
});
