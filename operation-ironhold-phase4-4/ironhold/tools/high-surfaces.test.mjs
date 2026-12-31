import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../assets/textures/high/', import.meta.url);
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const names = JSON.parse(html.match(/const NAMES = (\[[^\]]*\]), known/)[1].replace(/'/g, '"'));

test('every better surface has its script, and every picture it asks for in both forms', () => {
  const asked = new Set();
  for (const name of names){
    const added = {};
    vm.runInNewContext(fs.readFileSync(new URL(name+'.js', dir), 'utf8'),
      {HIGH:{add:(n, s) => { added[n] = s; }}, THREE:{Vector4:class{}, Vector3:class{}, Box3:class{}}});
    assert.deepEqual(Object.keys(added), [name]);
    assert.equal(typeof added[name].look, 'function');
    for (const picture in added[name].pictures){
      asked.add(picture);
      for (const kind of ['.jpg', '.bcn']) assert.ok(fs.existsSync(new URL(picture+kind, dir)), picture+kind);
    }
  }
  const there = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).map(f => f.slice(0, -4));
  assert.deepEqual(there.filter(f => !asked.has(f)), [], 'pictures nothing uses');
});
