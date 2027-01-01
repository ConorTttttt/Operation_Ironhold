// Run with: node --test tools/visual-preset.test.mjs
// Offline test of the graphics levels. This does not replace a WebGL test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
const Maps = createRequire(import.meta.url)('../multiplayer/maps.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cut = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); assert.ok(a>=0 && b>a, from); return html.slice(a, b); };
const table = cut('const GRAPHICS = Object.freeze', "const canvas   = document.getElementById('c')");
const runtime = cut('let shadowPart=[1,1];', '/* =========================================================================\n   GAME SETTINGS');
const LEVELS = ['low','medium','high','ultra'], CHOICES = ['pictures','shadows','shading','edges','sharp','extras','scans'];
function fixture(saved = {}, MAP = Maps.get('yard')) {
  const listen = o => Object.assign(o, {listeners:{}, addEventListener(k,fn){this.listeners[k]=fn;}});
  const buttons = [...LEVELS, ...LEVELS].map(name => listen({dataset:{graphics:name}, attributes:{}, setAttribute(k,v){this.attributes[k]=v;}}));
  const sliders = CHOICES.map(name => listen({dataset:{gfx:name}, nextElementSibling:{textContent:''}}));
  const panels = [listen({})], labels = [{textContent:''},{textContent:''}], notes = [{textContent:'plain'}];
  const doc = {querySelectorAll(sel){
    const found = {'[data-graphics]':buttons, '[data-gfx]':sliders, '[data-graphics-current]':labels, '[data-graphics-note]':notes, '[data-visual-panel]':panels}[sel];
    if(!found) throw new Error('unexpected DOM query '+sel);
    return found;
  }};
  const material = () => ({normalMap:null,needsUpdate:false,defines:{}});
  const floor=material(), crate=material();
  const storage = new Map(Object.entries(saved)), timers=[], done=[];
  const canvas = listen({}), page = listen({});
  const context = {MAP, HALF:MAP.half, MAXSHADOW:4096*2, document:doc, canvas, addEventListener:page.addEventListener.bind(page),
    dustField:{points:{visible:false}}, sunShafts:[{visible:false}], relief:[[floor,{id:'floor'}],[crate,{id:'crate'}]], grained:[floor,crate],
    sun:{shadow:{mapSize:{x:2048,y:2048,set(x,y){this.x=x;this.y=y;}},map:null}}, renderer:{shadowMap:{needsUpdate:false}},
    isGL2:true, IronholdMirror:{}, IronholdLight:{on:false, use(on){this.on=on;}}, finePictures:[()=>done.push('fine')], PACKED:{resize:()=>done.push('pictures')}, allocTargets:()=>done.push('targets'),
    setTimeout:fn=>{timers.push(fn);return timers.length;}, clearTimeout:id=>{timers[id-1]=()=>{};},
    localStorage:{getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)}};
  runInNewContext(table+`
    const ALL=[1.5,1.25,1,.88,.76,.64,.55], scaleSteps=()=>ALL.filter(s=>s<=[.76,1,1.25,1.5][graphics.sharp]);
    const SCALE_STEPS=scaleSteps(); let scaleIdx=SCALE_STEPS.indexOf(1), renderScale=SCALE_STEPS[scaleIdx];
    ${runtime}
    this.state=()=>({...graphics, scale:renderScale, steps:SCALE_STEPS.length, name:showGraphics()});`, context);
  return {buttons, sliders, panels, labels, notes, floor, storage, timers, done, canvas, page, context, state:context.state,
    pick(name){ buttons[LEVELS.indexOf(name)].listeners.click(); }};
}
test('all four levels and every single choice appear in both menus',()=>{
  for(const name of LEVELS) assert.equal(html.split(`data-graphics="${name}"`).length-1,2);
  for(const name of CHOICES) assert.equal(html.split(`data-gfx="${name}"`).length-1,2);
});
test('starts on Medium, which is the look the game had',()=>{
  const f=fixture(), s=f.state();
  assert.equal(s.name,'medium'); assert.equal(f.labels[0].textContent,'MEDIUM');
  assert.equal(f.context.sun.shadow.mapSize.x,2048); assert.equal(f.floor.normalMap.id,'floor');
  assert.equal(f.context.dustField.points.visible,true); assert.ok(!('FINE_GRAIN' in f.floor.defines));
  assert.deepEqual([s.shading,s.edges,s.scale],[0,1,1]);
  assert.equal(f.buttons[1].attributes['aria-pressed'],'true'); assert.equal(f.buttons[5].attributes['aria-pressed'],'true');
});
test('Low asks less of the graphics card, and is remembered',()=>{
  const f=fixture(); f.pick('low');
  assert.equal(f.context.sun.shadow.mapSize.x,1024); assert.equal(f.floor.normalMap,null);
  assert.equal(f.context.dustField.points.visible,false); assert.deepEqual(f.done,['pictures','targets']);
  const again=fixture(Object.fromEntries(f.storage)); assert.equal(again.state().name,'low');
});
test('High and Ultra add to Medium, and going back takes it away again',()=>{
  const f=fixture(); f.pick('ultra');
  assert.equal(f.context.sun.shadow.mapSize.x,4096); assert.ok('FINE_GRAIN' in f.floor.defines); assert.equal(f.state().shading,2);
  assert.equal(f.state().scale,1,'more than one dot per pixel is only climbed to when there is time to spare'); assert.equal(f.state().steps,7);
  f.pick('medium'); assert.ok(!('FINE_GRAIN' in f.floor.defines)); assert.equal(f.context.sun.shadow.mapSize.x,2048); assert.equal(f.state().steps,5);
  assert.ok(!f.done.includes('pictures'),'pictures keep their size');
  assert.equal(f.done.filter(d=>d==='fine').length,2,'the finer set is looked up on the way up and on the way down');
});
test('one choice alone makes it Custom',()=>{
  const f=fixture(), el=f.sliders[CHOICES.indexOf('sharp')]; el.value='0'; el.listeners.input();
  assert.equal(f.labels[0].textContent,'CUSTOM'); assert.equal(f.state().scale,.76); assert.equal(el.nextElementSibling.textContent,'75%');
});
test('scanned props come with High and Ultra, and can be chosen alone',()=>{
  const f=fixture(), el=f.sliders[CHOICES.indexOf('scans')];
  for(const [name, on] of [['low',0],['medium',0],['high',1],['ultra',1]]){ f.pick(name); assert.equal(f.state().scans,on,name); }
  f.pick('high'); el.value='0'; el.listeners.input();
  assert.equal(f.state().name,'custom'); assert.equal(f.state().pictures,2); assert.equal(el.nextElementSibling.textContent,'OFF');
  assert.equal(fixture(Object.fromEntries(f.storage)).state().scans,0,'stays off');
  /* saved before there was a choice */
  assert.equal(fixture({'ironhold.graphics.v2':'{"pictures":2,"shadows":2,"shading":1,"edges":1,"sharp":1,"extras":1}'}).state().name,'high');
  assert.equal(fixture({'ironhold.graphics.v2':'{"pictures":0,"shadows":0,"shading":0,"edges":0,"sharp":1,"extras":0}'}).state().name,'low');
});
test('old and broken choices still load',()=>{
  assert.equal(fixture({'ironhold.visual.v1':'competitive'}).state().name,'low');
  assert.equal(fixture({'ironhold.visual.v1':'cinematic'}).state().name,'medium');
  assert.equal(fixture({'ironhold.graphics.v2':'{"shadows":99,"edges":"x"}'}).state().name,'medium');
  assert.equal(fixture({'ironhold.graphics.v2':'nonsense'}).state().name,'medium');
});
test('a PC that High or Ultra stopped starts on Medium',()=>{
  const f=fixture(); f.pick('ultra');
  const after=fixture(Object.fromEntries(f.storage));                    // no pagehide: the PC froze
  assert.equal(after.state().name,'medium'); assert.match(after.notes[0].textContent,/Back on Medium/);
  assert.equal(fixture(Object.fromEntries(after.storage)).state().name,'medium','and stays there');
  f.page.listeners.pagehide(); assert.equal(fixture(Object.fromEntries(f.storage)).state().name,'ultra');   // closed as usual
  f.pick('ultra'); f.timers.at(-1)(); assert.equal(fixture(Object.fromEntries(f.storage)).state().name,'ultra');   // ran for a while
  f.pick('high'); f.canvas.listeners.webglcontextlost(); assert.equal(f.state().name,'medium');
});
test('no level touches what players see through, stand on or are hit by',()=>{
  assert.ok(html.includes('scene.fog = new THREE.FogExp2(FOG_COLOR, MAP.fog.density);'));          // the map alone decides it
  assert.equal(Maps.get('yard').fog.density,.0074);
  for(const word of ['fog','collider','worldSolid','groundMesh','hitbox','smoke','exposure','vig']) assert.ok(!new RegExp(word,'i').test(runtime),word);
  assert.ok(!/graphics\./.test(cut('function blocked(','function fireWeapon(')));
});
test('every picture and model the yard asks for is in the repository',()=>{
  const at=f=>readFileSync(new URL('../assets/'+f, import.meta.url)).length;
  const list=html.match(/for \(const \[tex, name\] of (\[\[[\s\S]*?\]\])\)/)[1], names=[...list.matchAll(/\['\w+','(\w+)'\]/g)].map(m=>m[1]);
  const bumps=[...html.match(/for \(const name of (\[.*?\])\)\s*relief\.push/)[1].matchAll(/'(\w+)'/g)].map(m=>m[1]+'_n');
  assert.equal(names.length,8); assert.equal(bumps.length,5);
  for(const n of [...names,...bumps]) assert.ok(at(`textures/${n}.jpg`)>1000,n);
  const fine=[...html.match(/const FINE_PICTURES = new Set\((\[.*?\])\)/s)[1].matchAll(/'(\w+)'/g)].map(m=>m[1]);
  for(const n of fine) for(const end of ['jpg','bcn']) assert.ok(at(`textures/${n}_fine.${end}`)>1000,n);
  assert.ok(at('props/containers.glb')>1000);
});
test('only High and Ultra use the baked light',()=>{
  const f=fixture();
  for(const name of [...LEVELS, 'low']){ f.pick(name); assert.equal(f.context.IronholdLight.on, name==='high' || name==='ultra', name); }
});
test('a map whose lamps exist only in the baked light has it on every level',()=>{
  const yard=Maps.get('yard'), f=fixture({},{...yard, light:{...yard.light, always:true}});
  for(const name of LEVELS){ f.pick(name); assert.equal(f.context.IronholdLight.on, true, name); }
});
