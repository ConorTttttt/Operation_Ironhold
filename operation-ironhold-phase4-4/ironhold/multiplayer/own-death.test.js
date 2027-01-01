'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const body=name=>{const i=html.indexOf('function '+name+'(');return html.slice(i,html.indexOf('\n}',i));};
test('dying in the mission is shown before its report',()=>{
 a.doesNotMatch(body('damagePlayer'),/endGame\(/);
 a.match(body('damagePlayer'),/ownDeath\.killedBy\(how\)/);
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
