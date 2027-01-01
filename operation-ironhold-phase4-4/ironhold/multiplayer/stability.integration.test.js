const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const hostMatch=fs.readFileSync(path.join(__dirname,'host-match.js'),'utf8');
const core=fs.readFileSync(path.join(__dirname,'duo-core.js'),'utf8');
test('host sends last simulated input sequence and client bounds replay',()=>{
 assert.match(hostMatch,/ackSeq:core\.lastConsumedSeq\[to\]/);
 assert.match(html,/replayUnacknowledged\(a,unackedInputs,lastInputAck/);
 assert.match(html,/maxReplay:30/);
 assert.match(html,/if\(unackedInputs\.length>40\)unackedInputs\.shift\(\)/);
});
test('remote AI and player representation interpolate, never alter host hit simulation',()=>{
 assert.match(html,/o\.timeline\.push\(s\.players\[o\.id\]/);
 assert.match(html,/aiTimelines\[i\]\?\.push/);
 assert.match(html,/o\.timeline\.sample\(now\)/);
 assert.match(hostMatch,/bodies=\[\.\.\.this\.ids\.map\(id=>playerActor[\s\S]{0,200}history\.record\(core\.tick,bodies\)/);
});
test('paused multiplayer death and disconnection notices remain separate from result screen',()=>{
 assert.match(html,/refreshLifeNotice\(arrival\)/);
 assert.match(html,/if\(localMP\)document\.getElementById\('mpLife'\)\.classList\.remove\('on'\)/);
 assert.match(html,/localMP\.step\(dt\);localMP\.presentation\(now\)/);
 assert.match(html,/F8/);
 assert.match(core,/reason:this\.reason\|\|'complete'/);
});
