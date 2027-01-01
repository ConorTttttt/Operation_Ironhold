'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const body=name=>{const i=html.indexOf('function '+name+'(');return html.slice(i,html.indexOf('\n}',i));};
test('dying in the mission is shown before its report',()=>{
 a.doesNotMatch(body('damagePlayer'),/endGame\(/);
 a.match(body('damagePlayer'),/ownDeath\.killedBy\(by \? by\.name/);
 a.match(html,/if \(t>=REPORT\)\{.*else if \(!localMP\) endGame\(false\);/);
});
test('a death that ends a match is shown before the end screen, and a new match clears it',()=>{
 a.match(body('endGame'),/if \(localMP\) ownDeath\.thenReport\(show\); else show\(\);/);
 a.match(body('resetWorldState'),/ownDeath\.clear\(\)/);
 a.match(html,/card\(report \? null : life\);/,'no countdown to a life that will not come');
});
test('losing the connection keeps its own notice, apart from the death card',()=>{
 a.match(html,/dead=ns\.code==='respawning'\|\|ns\.code==='eliminated'/);
 a.match(html,/ui\.dataset\.state=ns\.code;ui\.classList\.add\('on'\)/);
});
test('word of a kill may name the gun, and nothing else in its place',()=>{
 const {encode,parse}=require('../network/game-wire.cjs');
 const kill=gun=>({type:'hit-confirmed',role:'host',room:'abc',mode:'pvp',seq:3,shooter:'p1',target:'p2',part:'head',killed:true,gun});
 a.equal(parse(encode(kill('wr62'),'host'),'host','abc','pvp').gun,'wr62');
 a.throws(()=>encode(kill('<img>'),'host'));
});
test('there is a recording of every last cry',()=>{
 const n=Number(html.match(/\n    dying:(\d)/)[1]);a.ok(n);
 for(let i=1;i<=n;i++)a.ok(fs.existsSync(path.join(__dirname,`../audio/dying_${i}.flac`)));
});
test('a joining player hears which gun killed them',()=>a.match(html,/hurt\(\{seq:m\.seq,part:m\.part,killed:m\.killed,gun:m\.gun/));
