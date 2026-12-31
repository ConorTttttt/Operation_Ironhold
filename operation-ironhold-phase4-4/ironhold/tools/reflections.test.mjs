import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL('../'+path, import.meta.url), 'utf8');

test('reflections load after the baked light they lean on, and before any material', () => {
  const page = read('index.html'), at = s => { const i = page.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('assets/light/baked-light.js') < at('assets/light/mirror.js'));
  assert.ok(at('assets/light/mirror.js') < at('new THREE.WebGLRenderer'));
});

test('Low and Medium shaders are left alone: everything added sits behind the second sky light', () => {
  for (const added of read('assets/light/mirror.js').matchAll(/chunk\.\w+ \+?= `\s*(#if [^\n]*)/g)) assert.match(added[1], /NUM_HEMI_LIGHTS > 1/);
  assert.doesNotMatch(read('assets/light/baked-light.js'), /#if NUM_HEMI_LIGHTS > 1/);      // the gun's scene has three, and no baked light
});

test('the boxes round the water are sound', () => {
  const boxes = JSON.parse(read('assets/light/mirror.js').match(/PUDDLES = (\[[\s\S]*?\]\]);/)[1]);
  assert.ok(boxes.length > 20);
  for (const [x0, z0, x1, z1] of boxes) assert.ok(x0 < x1 && z0 < z1 && Math.max(-x0, -z0, x1, z1) <= 38);
});
