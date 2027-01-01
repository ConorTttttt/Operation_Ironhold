/* Host and joining player must stand in the same yard. Runs the game's own
   crate and barrel placement code as each player would. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {mapRandom,seededRandom}=require('./map-seed.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const start=html.indexOf('/* Props from here to the contact shadows'),end=html.indexOf('   Contact shadows / ground grime.');
const props=html.slice(start,end);
const placing=props.slice(props.indexOf('/* ---- crates'),props.indexOf('/* ---- burnt-out flatbed'));
const helpers=html.match(/const rand  = [\s\S]*?const pick  = .*\n/)[0];
function yard(search){const colliders=[];
  new Function('YARD','rng','PI','THREE','MAT','addCollider','mapRects','instancedByColor',helpers+placing)(
    true,mapRandom(search),Math.PI,{BoxGeometry:class{},CylinderGeometry:class{}},{},(...c)=>colliders.push(c),[],()=>{});
  return colliders;}
test('host and joining player build identical crates and barrels',()=>{
  const host=yard('?localmp=host&mode=pvp&room=duel1');
  assert.ok(host.length>50);
  assert.deepEqual(yard('?room=duel1&transport=moq&mode=pvp&localmp=client'),host);
  assert.notDeepEqual(yard('?localmp=host&room=duel2'),host);
});
test('single player still gets a fresh yard',()=>{
  assert.equal(mapRandom(''),Math.random);assert.notDeepEqual(yard(''),yard(''));
});
test('no unshared randomness is used while solid props are placed',()=>{
  assert.ok(start>0&&end>start);assert.doesNotMatch(props.replace(/^\s*(\/\*[\s\S]*?\*\/|rng = Math\.random;.*)$/gm,''),/Math\.random/);
  assert.match(props,/rng = window\.IronholdMapSeed\.mapRandom\(location\.search\)/);
  assert.match(props,/\nrng = Math\.random;/);
});
test('the shared sequence is even and in range',()=>{
  const r=seededRandom('x');let sum=0;for(let i=0;i<20000;i++){const v=r();assert.ok(v>=0&&v<1);sum+=v;}
  assert.ok(Math.abs(sum/20000-.5)<.01);
});
