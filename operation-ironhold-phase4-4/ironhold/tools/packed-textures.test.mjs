import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const originals = ['characters','props','textures','weapons'].flatMap(d => fs.readdirSync(path.join(assets, d))
  .filter(f => /\.(glb|jpg)$/.test(f)).map(f => path.join(assets, d, f)));

test('every model and picture has an up to date packed copy (tools/art/pack-textures.py)', () => {
  assert.ok(originals.length > 30);
  for (const file of originals){
    const data = fs.readFileSync(file.replace(/\.\w+$/, '.bcn')), start = 8 + data.readUInt32LE(4);
    assert.equal(data.toString('latin1', 0, 4), 'BCN\n');
    const note = JSON.parse(data.toString('utf8', 8, start));
    assert.equal(note.of, createHash('sha256').update(fs.readFileSync(file)).digest('hex'), path.basename(file)+' changed after it was packed');
    let size = start;
    for (const [w, h, levels] of note.images) for (let i=0; i<levels; i++)
      size += Math.ceil(Math.max(1, w>>i)/4) * Math.ceil(Math.max(1, h>>i)/4) * 16;
    assert.equal(data.length, size, path.basename(file));
  }
});
