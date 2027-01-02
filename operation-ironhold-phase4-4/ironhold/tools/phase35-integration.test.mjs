import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const hostMatch=readFileSync(new URL('../multiplayer/host-match.js',import.meta.url),'utf8');
const section=html.slice(html.indexOf('PHASE 3.5 — SAME-ORIGIN'));
test('multiplayer bootstraps shared simulation and host shot authority',()=>{
 assert.match(html,/multiplayer\/duo-core\.js/);
 assert.match(html,/multiplayer\/hit-authority\.js/);
 assert.match(section,/new coreAPI\.DuoHost/);
 assert.match(section,/new coreAPI\.FixedClock/);
 assert.match(hostMatch,/new Hits\.ShotAuthority/);
 assert.match(hostMatch,/for\(const id of (?:this\.)?ids\)[\s\S]*shots\.admit\('local-'\+id,id,'rifle'\)/);
});
test('multiplayer does not apply renderer-ray player or AI damage',()=>{
 const shooter=html.slice(html.indexOf('function fireWeapon(shown)'),html.indexOf('function damageEnemy('));
 assert.match(shooter,/if \(localMP\)\{ if \(landed!=='head'\) landed = b\.part; \}\s+else \{/);
 assert.match(shooter,/localMP \? shot \? shot\.bodies\(dir, far\) : \[\] :/);
 assert.doesNotMatch(shooter,/hostDamageRemote\(/);
 assert.match(shooter,/localMP \? localMP\.onLocalFired\(_fwd, /);
});
test('multiplayer physics, AI, damage and time have a shared host tick',()=>{
 assert.match(html,/if \(!localMP\) \{ \/\/ offline path/);
 assert.match(section,/fixedClock\.advance\(dt/);
 assert.match(section,/updateEnemy\(e,coreAPI\.DT\)/);
 assert.match(section,/G\.time=hostCore\.matchTicks\/60/);
 assert.match(hostMatch,/this\.harm\(target,pellet\.damage,id\)[\s\S]*harm\(target,damage,by\)\{[\s\S]{0,80}this\.core\.damage\(target,damage,by\)/);
});
test('host detects stale peer and reject shot carried over a respawn',()=>{
 assert.match(hostMatch,/req\.lifeId!==p\.lifeId/);
 assert.match(hostMatch,/core\.finish\('peer-disconnected'\)/);
 assert.match(section,/send\('ready',\{matchId,revision:readyRevision\}\)/);
});
test('standalone original single-player remains the unmodified default opt-in',()=>{
 assert.match(section,/if\(!\['host','client'\]\.includes\(role\)\)return null/);
 assert.match(html,/if\(!localMP\)\{/);
 assert.match(html,/const HIT_LAB_ENABLED/);
});
