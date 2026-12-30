// Run with: node --test tools/visual-preset.test.mjs
// Offline smoke test for Hybrid V1 preset wiring. This does not replace a WebGL test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('const VISUAL_PROFILES =');
const end = html.indexOf('/* =========================================================================\n   6. WORLD QUERIES', start);
assert.ok(start >= 0 && end > start, 'Preset runtime is present');
const segment = html.slice(start, end);
function fixture(saved = null) {
  const buttons = ['competitive', 'hybrid', 'cinematic', 'competitive', 'hybrid', 'cinematic']
    .map(name => ({dataset:{visual:name}, attributes:{}, listeners:{},
      setAttribute(k,v){this.attributes[k]=v;}, addEventListener(k,fn){this.listeners[k]=fn;}}));
  const panels = [{listeners:{},addEventListener(k,fn){this.listeners[k]=fn;}}];
  const labels = [{textContent:''},{textContent:''}];
  const doc = {querySelectorAll(sel){
    if(sel==='[data-visual]') return buttons;
    if(sel==='[data-visual-current]') return labels;
    if(sel==='[data-visual-panel]') return panels;
    throw new Error('unexpected DOM query '+sel);
  }};
  const material = () => ({normalMap:null,needsUpdate:false});
  const MAT={floor:material(),concrete:material(),container:material()};
  const cloned=material();
  const uniforms=Object.fromEntries(['bloom','vig','ab','grade','exposure','contrast','grainAmount'].map(k=>[k,{value:0}]));
  const sunMat={uniforms:{opacity:{value:0}}};
  const sunShafts=[{visible:false,material:sunMat},{visible:false,material:sunMat}];
  const shadow={mapSize:{x:2048,y:2048,set(x,y){this.x=x;this.y=y;}},map:null};
  const storage = new Map(saved?[['ironhold.visual.v1',saved]]:[]);
  const state={document:doc,compMat:{uniforms},dustField:{points:{visible:false}},
    sunShafts, sun:{shadow}, renderer:{shadowMap:{needsUpdate:false}}, MAT,
    relief:[[MAT.floor,{id:'floor'}],[MAT.concrete,{id:'props'}],[MAT.container,{id:'container'}],[cloned,{id:'container'}]],localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)}};
  const context={...state};
  runInNewContext(segment,context);
  return {buttons,panels,labels,uniforms,shadow,storage,context,state,cloned};
}
test('all presets appear in both menu and pause controls',()=>{
  for(const name of ['competitive','hybrid','cinematic']) {
    assert.equal((html.match(new RegExp(`data-visual="${name}"`,'g'))||[]).length,2);
  }
  assert.ok(html.includes('HYBRID V1'));
});
test('default hybrid enables modest atmosphere and microrelief',()=>{
  const f=fixture();
  assert.equal(f.labels[0].textContent,'HYBRID');
  assert.equal(f.uniforms.bloom.value,0.49);
  assert.equal(f.state.MAT.floor.normalMap.id,'floor');
  assert.equal(f.cloned.normalMap.id,'container');
  assert.equal(f.state.dustField.points.visible,true);
  assert.equal(f.buttons[1].attributes['aria-pressed'],'true');
  assert.equal(f.buttons[4].attributes['aria-pressed'],'true');
});
test('competitive reduces post effects and atlas costs without touching simulation',()=>{
  const f=fixture();
  const event={stopPropagation(){this.stopped=true;},stopped:false};
  f.buttons[0].listeners.click(event);
  assert.equal(event.stopped,true,'click must not start game');
  assert.equal(f.uniforms.grainAmount.value,0);
  assert.equal(f.state.dustField.points.visible,false);
  assert.equal(f.state.sunShafts[0].visible,false);
  assert.equal(f.shadow.mapSize.x,1024);
  assert.equal(f.cloned.normalMap,null);
  assert.equal(f.storage.get('ironhold.visual.v1'),'competitive');
  assert.equal(f.labels[1].textContent,'COMPETITIVE');
});
test('cinematic can restore relief, shafts, dust and high shadow resolution',()=>{
  const f=fixture('competitive');
  assert.equal(f.shadow.mapSize.x,1024);
  runInNewContext("setVisualProfile('cinematic')",f.context);
  assert.equal(f.state.sunShafts[0].visible,true);
  assert.equal(f.state.sunShafts[0].material.uniforms.opacity.value,0.92);
  assert.equal(f.shadow.mapSize.x,2048);
  assert.equal(f.state.MAT.container.normalMap.id,'container');
  assert.equal(f.cloned.normalMap.id,'container');
  assert.equal(f.storage.get('ironhold.visual.v1'),'cinematic');
});
test('unrecognized stored mode fails back to hybrid',()=>{
  const f=fixture('bogus');
  assert.equal(f.labels[0].textContent,'HYBRID');
});
test('all profiles preserve game-critical fog, collision and source functions',()=>{
  assert.match(html,/scene\.fog = new THREE\.FogExp2\(FOG_COLOR, 0\.0074\)/);
  assert.match(html,/function blocked\(/);
  assert.match(html,/function fireWeapon\(/);
  assert.match(html,/function updateEnemy\(/);
  assert.match(html,/function startGame\(/);
  assert.ok(!segment.includes('scene.fog.density='));
  assert.ok(!segment.includes('worldSolid.splice'));
});
test('every picture and model the yard asks for is in the repository',()=>{
  const at=f=>readFileSync(new URL('../assets/'+f, import.meta.url)).length;
  const list=html.match(/for \(const \[tex, name\] of (\[\[[\s\S]*?\]\])\)/)[1], names=[...list.matchAll(/\['\w+','(\w+)'\]/g)].map(m=>m[1]);
  const bumps=[...html.match(/for \(const name of (\[.*?\])\)\s*relief\.push/)[1].matchAll(/'(\w+)'/g)].map(m=>m[1]+'_n');
  assert.equal(names.length,8); assert.equal(bumps.length,5);
  for(const n of [...names,...bumps]) assert.ok(at(`textures/${n}.jpg`)>1000,n);
  assert.ok(at('props/containers.glb')>1000);
});
