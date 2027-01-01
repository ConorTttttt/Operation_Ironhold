// Packs dist-hub/ironhold.webhapp for Game Hub: the game as it is, with three.js in the
// package, behind a first screen that brings the players together.
//
//   node tools/build-hub.mjs <path to a Game_Hub checkout>
//
// The checkout supplies @theweave/api, esbuild and `hc`. Run holochain/build.sh first.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const VERSION = '4.7.1';
const hub = path.resolve(process.argv[2] || process.env.GAME_HUB || '../../../Game_Hub');
const need = (file, hint) => {
  if (!fs.existsSync(file)) throw new Error(`${file} is missing: ${hint}`);
  return file;
};
const fromHub = (file) => need(path.join(hub, file), 'build the Game_Hub checkout first');
const happ = need(path.resolve('../../holochain/play/ironhold_play.happ'), 'run holochain/build.sh first');
const hc = fromHub('resources/bins/hc');
fromHub('libs/api/dist/realtime.js');
const { build } = createRequire(fromHub('package.json'))('esbuild');

const out = path.resolve('dist-hub'), ui = path.join(out, 'ui');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(ui, 'multiplayer'), { recursive: true });

const swap = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`index.html no longer has ${from}`);
  return text.replace(from, to);
};
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const BRIDGE = '<script src="multiplayer/moq-bridge.js"></script>', FIRST = '<script src="multiplayer/maps.js"></script>';
let html = swap(fs.readFileSync('index.html', 'utf8'), CDN, './three.min.js');
html = swap(html, BRIDGE, `${BRIDGE}\n<script src="multiplayer/hub-bridge.js"></script>`);
html = swap(html, FIRST, `<script>window.ironholdRecords=window.parent.ironholdHub?.record;</script>\n${FIRST}`);
fs.writeFileSync(path.join(ui, 'game.html'), html);
fs.copyFileSync('vendor/three-r128.min.js', path.join(ui, 'three.min.js'));

const code = (f) => f.endsWith('.js') && !f.endsWith('.test.js');
for (const dir of ['multiplayer', 'vendor'])
  fs.cpSync(dir, path.join(ui, dir), { recursive: true, filter: (f) => fs.statSync(f).isDirectory() || code(f) });
fs.rmSync(path.join(ui, 'vendor/three-r128.min.js'));
// Game Hub cannot install more than about 110 MB. The pictures packed for graphics cards (.bcn) are
// half of the game and only save memory there: the game uses the ordinary ones when they are missing.
for (const dir of ['assets', 'audio']) fs.cpSync(dir, path.join(ui, dir), { recursive: true, filter: (f) => !f.endsWith('.bcn') });
for (const f of ['LICENSE', 'vendor/three-LICENSE']) fs.copyFileSync(f, path.join(ui, path.basename(f)));
for (const f of ['index.html', 'relay.js']) fs.copyFileSync(path.join('hub', f), path.join(ui, f));

const common = { bundle: true, target: 'es2022', minify: true, nodePaths: [path.join(hub, 'node_modules')] };
await build({ ...common, entryPoints: ['hub/start.mjs'], outfile: path.join(ui, 'start.js'), format: 'esm', define: { GAME_VERSION: JSON.stringify(VERSION) } });
// The page has the game's own modules already, so the bridge uses those.
const shared = {
  name: 'shared-modules',
  setup(b) {
    b.onResolve({ filter: /\/multiplayer\/[\w-]+\.js$/ }, ({ path: p }) => ({ path: path.basename(p), namespace: 'page' }));
    b.onLoad({ filter: /.*/, namespace: 'page' }, ({ path: file }) => {
      const name = /window\.(Ironhold\w+)=api/.exec(fs.readFileSync(path.join('multiplayer', file), 'utf8'))?.[1];
      if (!name) throw new Error(`multiplayer/${file} does not say its name on the page`);
      return { contents: `module.exports=globalThis.${name};` };
    });
  },
};
await build({ ...common, entryPoints: ['network/hub-bridge.cjs'], outfile: path.join(ui, 'multiplayer/hub-bridge.js'), format: 'iife', globalName: 'IronholdHub', plugins: [shared] });

execFileSync(path.join(hub, 'node_modules/.bin/bestzip'), [path.join(out, 'ui.zip'), ...fs.readdirSync(ui)], { cwd: ui });
fs.writeFileSync(path.join(out, 'web-happ.yaml'),
  `---\nmanifest_version: '0'\nname: ironhold\nui:\n  path: './ui.zip'\nhapp:\n  path: ${JSON.stringify(happ)}\n`);
execFileSync(hc, ['web-app', 'pack', '.'], { cwd: out, stdio: 'inherit' });
const file = path.join(out, 'ironhold.webhapp'), size = fs.statSync(file).size / 1e6;
console.log(`built ${file}  ${size.toFixed(0)} MB`);
if (size > 100) throw new Error('This is too large: Game Hub may fail to install it, and GitHub does not store it');
