/* The worker's copy of the collision code must stay the same as the page's. */
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
function source(text,name){const from=text.indexOf('function '+name+'(');assert.ok(from>0,name);
  let i=text.indexOf('{',text.indexOf(')',from)),depth=0;
  for(;;i++){if(text[i]==='{')depth++;else if(text[i]==='}'&&!--depth)return text.slice(from,i+1).replace(/^\s+/gm,'');}}
test('page and worker share the same collision code',()=>{
  const page=read('../index.html'),worker=read('map-collision.js');
  for(const f of ['blocked','depenetrate','moveSlide','groundAt','ceilingAt'])assert.equal(source(worker,f),source(page,f),f);
});
