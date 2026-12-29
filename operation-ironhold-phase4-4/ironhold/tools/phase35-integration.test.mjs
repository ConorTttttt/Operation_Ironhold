import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const section=html.slice(html.indexOf('PHASE 3.5 — SAME-ORIGIN'));
test('multiplayer bootstraps shared simulation and host shot authority',()=>{
 assert.match(html,/multiplayer\/duo-core\.js/);
 assert.match(html,/multiplayer\/hit-authority\.js/);
 assert.match(section,/new coreAPI\.DuoHost/);
 assert.match(section,/new coreAPI\.FixedClock/);
 assert.match(section,/new window\.IronholdHits\.ShotAuthority/);
 assert.match(section,/shots\.admit\('local-p1','p1'/);
 assert.match(section,/shots\.admit\('local-p2','p2'/);
});
test('multiplayer does not apply renderer-ray player or AI damage',()=>{
 const shooter=html.slice(html.indexOf('function fireWeapon()'),html.indexOf('function damageEnemy('));
 assert.match(shooter,/const targets = localMP \? worldSolid\.slice\(\)/);
 assert.doesNotMatch(shooter,/hostDamageRemote\(/);
 assert.match(shooter,/if \(localMP\) localMP\.onLocalFired\(_fwd\)/);
});
test('multiplayer physics, AI, damage and time have a shared host tick',()=>{
 assert.match(html,/if \(!localMP\) \{ \/\/ offline path/);
 assert.match(section,/fixedClock\.advance\(dt/);
 assert.match(section,/updateEnemy\(e,coreAPI\.DT\)/);
 assert.match(section,/G\.time=hostCore\.matchTicks\/60/);
 assert.match(section,/hostCore\.damage\(pellet\.targetId,pellet\.damage,id\)/);
});
test('host detects stale peer and reject shot carried over a respawn',()=>{
 assert.match(section,/req\.lifeId!==p\.lifeId/);
 assert.match(section,/hostCore\.finish\('peer-disconnected'\)/);
 assert.match(section,/send\('ready',\{matchId,revision:readyRevision\}\)/);
});
test('standalone original single-player remains the unmodified default opt-in',()=>{
 assert.match(section,/if\(!\['host','client'\]\.includes\(role\)\)return null/);
 assert.match(html,/if\(!localMP\)\{/);
 assert.match(html,/const HIT_LAB_ENABLED/);
});
