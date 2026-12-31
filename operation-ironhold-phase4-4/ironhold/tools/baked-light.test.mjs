import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the baked light file was made for the grid its script reads', () => {
  const js = fs.readFileSync(new URL('../assets/light/baked-light.js', import.meta.url), 'utf8');
  const list = name => JSON.parse(js.match(new RegExp(name+' = (\\[[^\\]]*\\])'))[1]);
  const [x, y, z] = list('CELLS'), [w, h] = list('GROUND'), data = fs.readFileSync(new URL('../assets/light/yard.bin', import.meta.url));
  const head = data.readUInt32LE(0), made = JSON.parse(data.subarray(4, 4+head));
  assert.deepEqual([made.cells, made.from, made.step], [[x, y, z], list('FROM'), +js.match(/STEP = ([\d.]+)/)[1]]);
  assert.equal(data.length, 4 + head + x*y*z*8 + w*h*4);
  assert.ok(made.still.length > 50);
});
