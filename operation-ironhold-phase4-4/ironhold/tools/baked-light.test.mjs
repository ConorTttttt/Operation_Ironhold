import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';

const {LIST} = createRequire(import.meta.url)('../multiplayer/maps.js');

for (const {id, light} of LIST) if (light) test('the baked light file was made for the grid the game reads: '+id, () => {
  const [x, y, z] = light.cells, [w, h] = light.ground, data = fs.readFileSync(new URL('../assets/light/'+light.file, import.meta.url));
  const head = data.readUInt32LE(0), made = JSON.parse(data.subarray(4, 4+head));
  assert.deepEqual([made.cells, made.from, made.step], [light.cells, light.from, light.step]);
  assert.equal(data.length, 4 + head + x*y*z*8 + w*h*4);
  assert.ok(made.still.length > 50);
});
