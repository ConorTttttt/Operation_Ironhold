import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the baked light file is the size its script expects', () => {
  const js = fs.readFileSync(new URL('../assets/light/baked-light.js', import.meta.url), 'utf8');
  const list = name => JSON.parse(js.match(new RegExp(name+' = (\\[[^\\]]*\\])'))[1]);
  const [x, y, z] = list('CELLS'), [w, h] = list('GROUND');
  assert.equal(fs.statSync(new URL('../assets/light/corner.bin', import.meta.url)).size, x*y*z*8 + w*h*4);
});
