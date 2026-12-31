// Runs open matches over Game Hub's real lobby: one Holochain conductor per player, all on
// this PC. Takes about a minute.
//
//   node on-holochain.mjs <folder with holochain and kitsune2-bootstrap-srv> <lobby.happ> <folder with node_modules/@holochain/client>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { OpenMatches } from '../open-matches.mjs';
import { parseRoster } from '../messages.mjs';

const [bins, happ, modules] = process.argv.slice(2).map((p) => path.resolve(p));
const { AdminWebsocket, AppWebsocket, encodeHashToBase64, decodeHashFromBase64 } = await import(
  pathToFileURL(createRequire(path.join(modules, 'x.js')).resolve('@holochain/client')).href);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'open-matches-')), children = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Starts a program and resolves with the first match of `ready` in what it prints. */
function start(program, args, ready, input) {
  const child = spawn(path.join(bins, program), args, { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, RUST_LOG: 'error', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' } });
  children.push(child);
  if (input !== undefined) child.stdin.end(input);
  return new Promise((ok, no) => {
    let text = '';
    const read = (d) => { text += d; const m = ready.exec(text); if (m) ok({ child, found: m[1] }); };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', (c) => no(new Error(`${program} stopped (${c})\n${text.slice(-1500)}`)));
    setTimeout(() => no(new Error(`${program} did not start\n${text.slice(-1500)}`)), 40_000).unref();
  });
}
async function until(what, test, ms = 60_000) {
  const from = Date.now();
  while (!(await test())) {
    if (Date.now() - from > ms) throw new Error(`Waited too long: ${what}`);
    await sleep(50);
  }
  return Date.now() - from;
}

async function player(name, server) {
  const dir = path.join(root, name), wsClientOptions = { origin: 'test' };
  fs.mkdirSync(path.join(dir, 'ks'), { recursive: true });
  const config = path.join(dir, 'conductor.yaml');
  // JSON is YAML. The network settings are those that Game Hub writes.
  fs.writeFileSync(config, JSON.stringify({
    data_root_path: dir,
    keystore: { type: 'lair_server_in_proc', lair_root: path.join(dir, 'ks') },
    admin_interfaces: [{ driver: { type: 'websocket', port: 0, allowed_origins: '*' } }],
    network: { bootstrap_url: server, relay_url: server + '/relay', target_arc_factor: 1, advanced: {
      coreBootstrap: { backoffMaxMs: 30000 }, coreSpace: { reSignExpireTimeMs: 30000, reSignFreqMs: 30000 },
      irohTransport: { relayAllowPlainText: true }, mdnsBootstrap: { enabled: false } } },
  }));
  const { child, found } = await start('holochain', ['-c', config, '--piped'], /###ADMIN_PORT:(\d+)###/, 'test');
  const admin = await AdminWebsocket.connect({ url: new URL(`ws://127.0.0.1:${found}`), wsClientOptions });
  const agent_key = await admin.generateAgentPubKey(), installed_app_id = 'lobby';
  const { cell_info } = await admin.installApp({ source: { type: 'path', value: happ }, installed_app_id, agent_key, network_seed: 'open-matches-test' });
  await admin.enableApp({ installed_app_id });
  await admin.authorizeSigningCredentials(cell_info.lobby[0].value.cell_id);
  const { port } = await admin.attachAppInterface({ allowed_origins: '*' });
  const { token } = await admin.issueAppAuthenticationToken({ installed_app_id });
  const app = await AppWebsocket.connect({ url: new URL(`ws://127.0.0.1:${port}`), token, wsClientOptions });
  const call = (fn_name, payload = null) => app.callZome({ role_name: 'lobby', zome_name: 'lobby', fn_name, payload });

  const me = encodeHashToBase64(agent_key), heard = new Set(), p = { name, me, child, seats: [], starts: [], got: [] };
  // Whom the lobby store tells things: those heard from, and those listed as here.
  p.audience = async () => {
    const recent = (await call('get_recent_agents')).map((a) => encodeHashToBase64(a));
    return [...new Set([...heard, ...recent])].filter((a) => a !== me);
  };
  const fake = (kind) => 'uhCAk' + `${kind}-${name}-`.padEnd(48, 'x');
  p.keys = { game: fake('game'), records: fake('records') };
  p.m = new OpenMatches({
    me: () => me, nickname: () => name, version: '4.7.1',
    lobby: { audience: p.audience, send: (content, to) => call('send_message', { content, agents: to.map((a) => decodeHashFromBase64(a)) }) },
    on: { seat: (invite) => { p.seats.push(invite); void p.m.ready(p.keys); }, start: (s) => p.starts.push(s) },
  });
  app.on('signal', (signal) => {
    if (signal.type !== 'app') return;
    const { content, from } = signal.value.payload, sender = encodeHashToBase64(from);
    heard.add(sender);
    p.got.push(content);
    p.m.receive(sender, content);
  });
  p.host = (mode) => p.m.host({ mode, keys: p.keys, invite: async () => 'invite-of-' + name });
  p.sees = (host) => p.m.matches.find((m) => m.host === host.me);
  await call('arrive');
  await p.m.open();
  return p;
}

const log = (text) => console.log(text), times = {};
try {
  const { found } = await start('kitsune2-bootstrap-srv', ['--listen', '127.0.0.1:0'], /#kitsune2_bootstrap_srv#listening#(127\.0\.0\.1:\d+)#/);
  const server = 'http://' + found, began = Date.now();
  const [ada, bo, cy, di] = await Promise.all(['ada', 'bo', 'cy', 'di'].map((n) => player(n, server)));
  log(`4 conductors ready after ${Date.now() - began} ms`);
  await ada.host('teams');
  times.listed = await until('everybody sees the match', () => [bo, cy, di].every((p) => p.sees(ada)), 90_000);

  // Somebody who comes later sees a match that was listed before.
  const eve = await player('eve', server);
  times.newcomer = await until('a newcomer sees the match', () => eve.sees(ada), 90_000);

  // Four players for three places.
  const guests = [bo, cy, di, eve];
  let from = Date.now();
  await Promise.all(guests.map((p) => p.m.join(p.sees(ada))));
  await until('three start and one is refused', () => guests.filter((p) => p.starts.length === 1).length === 3 && guests.filter((p) => p.m.joining.status === 'over').length === 1);
  times.joinToStart = Date.now() - from;
  const late = guests.find((p) => !p.starts.length), four = [ada, ...guests.filter((p) => p !== late)];
  assert.ok(['full', 'gone'].includes(late.m.joining.reason));
  assert.equal(new Set(four.map((p) => p.starts[0].roster)).size, 1);
  const { players, mode } = parseRoster(ada.starts[0].roster);
  assert.deepEqual([mode, players.length, players[0]], ['teams', 4, ada.keys.records]);
  assert.deepEqual([...players].sort(), four.map((p) => p.keys.records).sort());
  assert.ok(!late.got.some((t) => /invite-of|game-|records-/.test(t)), 'the refused player got nothing to connect with');
  times.gone = await until('the match leaves the list', () => !late.sees(ada));
  log(`2v2: started, ${late.name} was refused (${late.m.joining.reason})`);

  // Two players for one place, five times.
  await late.m.leave();
  const [host, other] = four.slice(1), rivals = [late, other];
  for (let round = 1; round <= 5; round++) {
    for (const p of [host, ...rivals]) { await p.m.leave(); p.starts = []; }
    await host.host(['duel', 'gun_game', 'coop'][round % 3]);
    const id = host.m.hosting.id;
    await until('both see it', () => rivals.every((p) => p.sees(host)?.id === id));
    await Promise.all(rivals.map((p) => p.m.join(p.sees(host))));
    await until('one starts', () => host.starts.length === 1 && rivals.some((p) => p.starts.length === 1) && rivals.some((p) => p.m.joining.status === 'over'));
    assert.equal(rivals.filter((p) => p.starts.length).length, 1);
  }
  log('last place: asked for by two at once 5 times, always given to exactly one');

  // A host whose Game Hub is killed cannot say goodbye.
  await host.m.stopHosting();
  await host.host('duel');
  await until('it is listed', () => rivals.every((p) => p.sees(host)));
  host.child.removeAllListeners('exit');
  host.child.kill('SIGKILL');
  times.vanished = await until('it leaves the list', () => rivals.every((p) => !p.sees(host)), 60_000);
  assert.ok(times.vanished <= 42_000);
  log('times in ms: ' + JSON.stringify(times));
  log('PASS');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  for (const c of children) { c.removeAllListeners('exit'); c.kill('SIGKILL'); }
  await sleep(300);
  fs.rmSync(root, { recursive: true, force: true });
  process.exit();
}
