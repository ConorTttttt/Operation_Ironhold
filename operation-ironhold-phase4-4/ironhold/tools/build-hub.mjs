// Packs dist-hub/ironhold.webhapp for Game Hub: the game as it is, with three.js in the
// package, behind a first screen that finds the other player.
//
//   node tools/build-hub.mjs <path to a Game_Hub checkout>
//
// The checkout supplies @theweave/api, esbuild, `hc` and, for this trial, the example DNA.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const hub = path.resolve(process.argv[2] || process.env.GAME_HUB || '../../../Game_Hub');
const need = (file) => {
  const full = path.join(hub, file);
  if (!fs.existsSync(full)) throw new Error(`${full} is missing: build the Game_Hub checkout first`);
  return full;
};
const happ = need('example/workdir/example-applet.happ');
const hc = need('resources/bins/hc');
need('libs/api/dist/realtime.js');
const { build } = createRequire(need('package.json'))('esbuild');

const out = path.resolve('dist-hub'), ui = path.join(out, 'ui');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(ui, 'multiplayer'), { recursive: true });

const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const html = fs.readFileSync('index.html', 'utf8');
if (!html.includes(CDN)) throw new Error('three.js CDN tag not found');
fs.writeFileSync(path.join(ui, 'game.html'), html.replace(CDN, './three.min.js'));
fs.copyFileSync('vendor/three-r128.min.js', path.join(ui, 'three.min.js'));
for (const f of fs.readdirSync('multiplayer').filter((f) => f.endsWith('.js') && !f.endsWith('.test.js')))
  fs.copyFileSync(path.join('multiplayer', f), path.join(ui, 'multiplayer', f));
for (const f of ['LICENSE', 'vendor/three-LICENSE']) fs.copyFileSync(f, path.join(ui, path.basename(f)));
fs.copyFileSync('hub/index.html', path.join(ui, 'index.html'));
await build({
  entryPoints: ['hub/start.mjs'],
  outfile: path.join(ui, 'start.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  nodePaths: [path.join(hub, 'node_modules')],
});

execFileSync(path.join(hub, 'node_modules/.bin/bestzip'), [path.join(out, 'ui.zip'), ...fs.readdirSync(ui)], { cwd: ui });
fs.writeFileSync(path.join(out, 'web-happ.yaml'),
  `---\nmanifest_version: '0'\nname: ironhold\nui:\n  path: './ui.zip'\nhapp:\n  path: ${JSON.stringify(happ)}\n`);
execFileSync(hc, ['web-app', 'pack', '.'], { cwd: out, stdio: 'inherit' });
console.log('built', path.join(out, 'ironhold.webhapp'));
