const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Danger,force,NEAR,REACH}=require('./danger.js'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const run=(d,secs)=>{for(let i=0;i<secs*60;i++)d.step(1/60);return d;};
const parts=d=>[d.edges,d.flinch,d.rumble,d.dirt];
test('only shots that come close count, and a burst weighs more than one',()=>{
  const d=new Danger();d.shot(NEAR);d.shot(9);assert.deepEqual(parts(d),[0,0,0,0]);
  d.shot(.5);const one=d.edges;assert.ok(one>.2&&one<.6);d.shot(.5);d.shot(.5);assert.ok(d.edges>one);
  for(let i=0;i<50;i++)d.shot(0);assert.ok(parts(d).every(v=>v>=0&&v<=1));
});
test('a blast is felt less from further off and behind a wall, and throws no dirt through one',()=>{
  assert.ok(force(2)>force(6)&&force(6)>force(6,true));assert.equal(force(REACH),0);
  const open=new Danger(),wall=new Danger();open.blast(2,false);wall.blast(2,true);
  assert.ok(open.dirt>.8);assert.equal(wall.dirt,0);assert.ok(open.rumble>wall.rumble);
});
test('everything wears off within two and a half seconds, at any frame rate',()=>{
  const d=new Danger();d.blast(0,false);d.shot(0);run(d,2.5);assert.deepEqual(parts(d),[0,0,0,0]);
  const slow=new Danger();slow.blast(0,false);for(let i=0;i<50;i++)slow.step(.05);assert.deepEqual(parts(slow),[0,0,0,0]);
});
test('each effect has a slider in both menus that goes down to nothing',()=>{
  for(const key of ['shake','closeShots','dirt','ringing']){
    assert.equal(html.split(`data-set="${key}"`).length-1,2,key);
    assert.match(html,new RegExp(`\\n  ${key}:\\{base:[^\\n]*min:0, max:1,`),key);
  }
});
test('a team-mate\'s shots never count as danger',()=>{
  assert.match(html,/emitCombat\('remote-shot',\{[^\n]*friend/);assert.match(html,/bulletsPast\(e\.muzzle, e\.bullets\.map\(b => b\.end\), e\.friend\)/);
});
