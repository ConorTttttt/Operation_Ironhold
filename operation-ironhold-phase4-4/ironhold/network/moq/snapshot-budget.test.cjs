'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const {DuoHost}=require('../../multiplayer/duo-core.js');
const {compact}=require('../../multiplayer/net-snapshot.js');
const {seal}=require('./contract.cjs');
function dummyHost(){return new DuoHost({mode:'coop',move:(p,x,z)=>({x:p.x+x,z:p.z+z}),ground:()=>0});}
function makeSnapshot(n=10){const host=dummyHost();const x=host.snapshot();
  return {...x,matchId:'match1',matchRevision:1,time:178.225,kills:1,over:false,win:false,
    ai:Array.from({length:n},(_,i)=>({x:Math.sin(i*1.13)*28.15231424241,
      y:Math.cos(i*.13)*1.124552841,z:Math.cos(i*1.933)*25.13835971317,
      yaw:Math.sin(i*.873),hp:100-i,dead:false}))};}
function encodedSize(snapshot){let message={room:'r1',mode:'coop',role:'host',type:'snapshot',snapshot};
  let packet={...seal(message,'host','r1','coop'),session_id:'a'.repeat(24)};
  return zlib.deflateSync(Buffer.from(JSON.stringify(packet)),{level:1}).length;
}
test('snapshot compact is a copy and preserves authoritative tick, HP and match id',()=>{
  const s=makeSnapshot(10), before=s.ai[3].x;const c=compact(s);
  assert.notStrictEqual(c,s);assert.equal(s.ai[3].x,before);
  assert.equal(c.ai[3].x,Math.round(before*1000)/1000);
  assert.equal(c.tick,s.tick);assert.equal(c.players.p1.hp,s.players.p1.hp);
  assert.equal(c.matchId,s.matchId);
});
test('ten active enemies fit into 1024-byte compressed Latest MoQ object in representative fixture',()=>{
  const before=encodedSize(makeSnapshot(10));const after=encodedSize(compact(makeSnapshot(10)));
  assert.ok(after<before,`${after} >= ${before}`);
  assert.ok(after<=1024,`${after} bytes exceeded MoQ Latest capacity`);
});
test('non-finite hitbox or AI data fails closed; does not serialize NaN as null',()=>{
  assert.throws(()=>compact({tick:1,x:NaN}),/non-finite/);
  assert.throws(()=>compact({tick:1,x:Infinity}),/non-finite/);
});
test('oversized larger sessions still require interest management (do not assume quantization solves scaling)',()=>{
  assert.ok(encodedSize(compact(makeSnapshot(64)))>1024);
});
test('preflight fails closed on over-budget object without native driver crash',()=>{
  const {snapshotFits,compressedSize}=require('./snapshot-budget.cjs');
  const ok={...seal({room:'r1',mode:'coop',role:'host',type:'snapshot',snapshot:compact(makeSnapshot(10))},'host','r1','coop'),session_id:'a'.repeat(24)};
  const tooLarge={...seal({room:'r1',mode:'coop',role:'host',type:'snapshot',snapshot:compact(makeSnapshot(64))},'host','r1','coop'),session_id:'a'.repeat(24)};
  assert.equal(snapshotFits(ok),true);
  assert.equal(snapshotFits(tooLarge),false);
  assert.ok(compressedSize(tooLarge)>1024);
});
