'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {track,seal,unseal,isFresh,makeSeen,authorizeMatch}=require('./contract.cjs');
const room='testroom',mode='pvp';
const input=n=>({seq:n,forward:1,strafe:0,yaw:0,pitch:0,sprint:false,crouch:false,jump:false,reload:false});
const msg=(type,role,extra)=>({type,role,room,mode,...extra});
test('MoQ track namespaces uniquely scope game, room, mode, role and class',()=>{
 assert.equal(track(room,mode,'client','inputs'),'operation-ironhold/v2/testroom/pvp/client/inputs');
 assert.notEqual(track(room,mode,'host','snapshots'),track(room,mode,'client','snapshots'));
 assert.throws(()=>track('../room',mode,'host','events'));
});
test('client inputs are routed onto their own input track',()=>{
 const p=seal(msg('input','client',{matchId:'m1',input:input(1)}),'client',room,mode);
 assert.equal(p.track,track(room,mode,'client','inputs'));
 assert.equal(unseal(p,'client',room,mode).input.seq,1);
 assert.equal(unseal(p,'host',room,mode),null);
});
test('forged client snapshots rejected',()=>{
 assert.throws(()=>seal(msg('snapshot','client',{snapshot:{}}),'client',room,mode));
});
test('mismatched track, game or mode are rejected',()=>{
 const p=seal(msg('input','client',{matchId:'m1',input:input(1)}),'client',room,mode);
 assert.equal(unseal({...p,track:track(room,mode,'client','events')},'client',room,mode),null);
 assert.equal(unseal({...p,game:'other'},'client',room,mode),null);
 assert.equal(unseal({...p,mode:'coop'},'client',room,mode),null);
});
test('out of order and repeated inputs are discarded',()=>{
 const x=makeSeen();assert.ok(authorizeMatch(x,'m1',1));
 assert.ok(isFresh(msg('input','client',{matchId:'m1',input:input(2)}),x));
 assert.equal(isFresh(msg('input','client',{matchId:'m1',input:input(2)}),x),false);
 assert.equal(isFresh(msg('input','client',{matchId:'m1',input:input(1)}),x),false);
 assert.ok(isFresh(msg('input','client',{matchId:'m1',input:input(3)}),x));
});
test('snapshots drop old ticks, allow a different match',()=>{
 const x=makeSeen(), snap=(tick,matchId,matchRevision)=>msg('snapshot','host',{snapshot:{tick,matchId,matchRevision}});
 assert.ok(authorizeMatch(x,'m1',1));
 assert.ok(isFresh(snap(10,'m1',1),x));assert.ok(!isFresh(snap(9,'m1',1),x));
 assert.equal(isFresh(snap(0,'m2',2),x),false);
 assert.ok(authorizeMatch(x,'m2',2));
 assert.ok(isFresh(snap(0,'m2',2),x));
});
test('events are never removed by latest-state deduplication',()=>{
 const x=makeSeen();assert.ok(isFresh(msg('match-end','host',{}),x));
 assert.ok(isFresh(msg('match-end','host',{}),x));
});

test('host-issued revisions gate rematches and prevent stale old-match input',()=>{
 const seen=makeSeen();assert.ok(authorizeMatch(seen,'m1',1));
 assert.ok(isFresh(msg('input','client',{matchId:'m1',input:input(600)}),seen));
 assert.equal(isFresh(msg('input','client',{matchId:'m2',input:input(999)}),seen),false);
 assert.equal(authorizeMatch(seen,'m1',0),false);
 assert.equal(authorizeMatch(seen,'fake',1),false);
 assert.ok(authorizeMatch(seen,'m2',2));
 assert.ok(isFresh(msg('input','client',{matchId:'m2',input:input(1)}),seen));
 assert.equal(isFresh(msg('input','client',{matchId:'m1',input:input(999)}),seen),false);
 assert.equal(authorizeMatch(seen,'m1',1),false);
 assert.ok(isFresh(msg('input','client',{matchId:'m2',input:input(2)}),seen));
});
