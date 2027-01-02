'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {FALLS,blow}=require('./falls.js');
const at={x:0,y:0,z:0},pump={damage:25,pellets:9},rifle={damage:34,pellets:1},sniper={damage:150,pellets:1};
const from=m=>({x:0,y:0,z:-m});
test('a body is pushed the way the shot went, or away from where it came from',()=>{
 const b=blow({gun:rifle,at,dir:{x:3,y:-1,z:4},from:from(5)});a.ok(Math.abs(b.x-.6)<1e-9&&Math.abs(b.z-.8)<1e-9);
 a.deepEqual([blow({gun:rifle,at,from:from(5)}).x,blow({gun:rifle,at,from:from(5)}).z],[0,1]);
});
test('a shotgun throws someone back up close, and hardly at all from far away',()=>{
 const near=blow({gun:pump,at,from:from(2)}),far=blow({gun:pump,at,from:from(30)});
 a.equal(near.speed,FALLS.shotgun[0]);a.ok(near.lift>1);a.equal(far.speed,FALLS.shotgun[1]);a.equal(far.lift,0);
 a.equal(blow({gun:pump,at,from:from(2),part:'head'}).drop,false,'even by the head');
});
test('a headshot drops them where they stand',()=>{
 a.equal(blow({gun:rifle,at,part:'head',from:from(9)}).drop,true);a.equal(blow({gun:rifle,at,part:'chest',from:from(9)}).drop,false);
});
test('a heavier bullet pushes harder, but less than a shotgun up close',()=>{
 const s=g=>blow({gun:g,at,from:from(2)}).speed;a.ok(s(sniper)>s(rifle));a.ok(s(pump)>s(sniper));
});
test('a grenade throws them away from it, and up, and less at the edge',()=>{
 const near=blow({gun:'blast',at,from:from(1)}),edge=blow({gun:'blast',at,from:from(7)});
 a.ok(near.z===1&&near.speed>edge.speed&&near.lift>edge.lift&&near.part==='blast');
});
test('nothing known, or a blow from the same spot, gives plain numbers',()=>{
 for(const b of [blow({at}),blow({at,from:at,gun:'blast'}),blow({at,from:at,gun:'knife'})])for(const k of ['x','z','speed','lift'])a.ok(Number.isFinite(b[k]));
});
test('the game tells every body what struck it',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 a.match(html,/s\.die\(e\.blow && fallOf\(e\.obj\.position, e\.blow\)\)/);a.match(html,/s\.die\(fallFor\(s\)\)/);
 a.match(html,/function tell\(target,by,part,gun,seq,wall\)\{\n    struck\(target,by,part,gun\);/);
});
