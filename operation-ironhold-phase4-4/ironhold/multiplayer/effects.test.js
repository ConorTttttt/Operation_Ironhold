const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./effects.js');
const E=globalThis.IronholdEffects,read=f=>fs.readFileSync(path.join(__dirname,f),'utf8'),html=read('../index.html'),smoke=read('smoke-shader.js');

/* only what create() touches */
class Attr{constructor(a){this.array=a;this.updateRange={offset:0,count:-1};}setUsage(){}}
const THREE={InstancedInterleavedBuffer:Attr,InterleavedBufferAttribute:Attr,BufferAttribute:Attr,ShaderMaterial:class{constructor(o){Object.assign(this,o);}},Color:class{},
  InstancedBufferGeometry:class{setAttribute(){}setIndex(){}},Mesh:class{constructor(g,m){this.geometry=g;this.material=m;this.visible=true;}}};
const make=o=>E.create({THREE,smoke:{FADE:'',uniforms:()=>({})},scene:{add(){}},camera:{matrixWorldInverse:{elements:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}},sunDir:{},sheet:{},...o});
const puff={color:[1,1,1],size:.1,life:.1,grav:0,drag:0};

test('nothing is drawn while the yard is quiet, but the shader is built before the first shot',()=>{
  const fx=make();
  assert.equal(fx.mesh.geometry.instanceCount,1);assert.equal(fx.mesh.visible,true);
  fx.update(.016);assert.equal(fx.mesh.visible,false);
  fx.spawn(0,1,-5,0,0,0,puff);fx.update(.016);assert.equal(fx.mesh.visible,true);assert.equal(fx.count,1);
  for(let i=0;i<8;i++)fx.update(.016);
  assert.equal(fx.count,0);assert.equal(fx.mesh.visible,false);
});
test('even a slow frame shows a flash once',()=>{
  const fx=make();fx.spawn(0,1,-5,0,0,0,{...puff,life:.03,light:true});
  fx.update(.1);assert.equal(fx.count,1);fx.update(.1);assert.equal(fx.count,0);
});
test('a full pool drops the oldest instead of growing',()=>{
  const fx=make({most:20});for(let i=0;i<50;i++)fx.spawn(0,1,-i,0,0,0,puff);
  fx.update(.016);assert.equal(fx.count,20);
});
test('things far away are drawn before what is in front of them',()=>{
  const fx=make({most:4});for(const z of [-2,-9,-5])fx.spawn(0,1,z,0,0,0,puff);
  fx.update(.016);
  assert.equal(fx.count,3);
  assert.deepEqual([0,1,2].map(i=>fx.data[i*17+2]),[-9,-5,-2]);
});
test('the pictures leave a clear rim, so neighbours never bleed into each other',()=>{
  const {data,size}=E.drawSheet();assert.equal(data.length,size*size*4);
  for(let i=0;i<size;i++)for(const edge of [0,127,128,255,256,383,384,511]){assert.equal(data[(i*size+edge)*4+3],0);assert.equal(data[(edge*size+i)*4+3],0);}
  for(let c=0;c<13;c++){let most=0;for(let y=0;y<128;y++)for(let x=0;x<128;x++)most=Math.max(most,data[(((c>>2)*128+y)*size+(c&3)*128+x)*4+3]);assert.ok(most>120,'picture '+c);}
});
test('effects and haze are the same at every graphics level',()=>{
  /* dust and smoke can hide a player, so nothing in how they are made may look at the graphics choice */
  assert.doesNotMatch(read('effects.js'),/graphics\.|extras/);
  assert.doesNotMatch(smoke,/graphics\.|extras/);
  for(const [from,to] of [['/* --- impact effects --- */','/* --- laser dots'],['  function fxBlast(i){','  function drawItems']]){
    const i=html.indexOf(from),j=html.indexOf(to,i);assert.ok(i>0&&j>i,from);assert.doesNotMatch(html.slice(i,j),/graphics\./);
  }
});
test('the smoke that is drawn is still the sum the match uses',()=>{
  assert.match(smoke,/smokeK\[i\]\.x\*\(\(1\.0-off\/R2\)\*\(v-u\)-\(v\*v\*v-u\*u\*u\)\/\(3\.0\*R2\)\)/);
  /* billows may thin only the outer rim, where the cloud is nearly clear */
  assert.match(smoke,/s \*= mix\(1\.0, smoothstep\(0\.10,0\.62,[^)]*n\), smoothstep\(0\.62,0\.98,length\(p\)\/R\)\);/);
});
test('every place that hands over the smoke gives the time too, or it would stop drifting',()=>{
  const calls=[...html.matchAll(/SMOKE\.update\(([^;]*)\);/g)].map(m=>m[1]);
  assert.ok(calls.length>=2);for(const c of calls)assert.match(c,/smokeTime(, lightAt)?$/,c);
});
