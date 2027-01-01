// The first screen in Game Hub. It takes the match that the hub arranged, or lets party
// members arrange one here, connects the players and opens the game in a frame. After the
// match it hands the result to the hub.
import { AppletServices, WeaveClient } from '@theweave/api';
import { decodeHashFromBase64, encodeHashToBase64 } from '@holochain/client';
import { decode, encode } from '@msgpack/msgpack';
import { Table, gameMode, gameUrl, hubMode, isTogether, placesOf, randomHex, sizeOf, SILENT_MS } from './table.mjs';

/* global GAME_VERSION, filled in by tools/build-hub.mjs */
const TICK_MS = 1000;
const { IronholdModes: Modes, IronholdMaps: Maps } = window;
const $ = (id) => document.getElementById(id);

const services = new AppletServices();
services.getAssetInfo = async () => ({ name: 'Operation Ironhold', icon_src: '' });

let weave, me, myKey = null, online = {}, names = new Map();
let table = null, map = 'yard', frame = null, problem = '', stuck = false;
let sessions = {}, relay = null;
/** What this player keeps of the round that is being played. */
let round = null;
/** Matches that party members arrange here: {id, mode, players, at} by who hosts them. */
let offers = new Map(), hosting = null, joined = null;
/** The hub's match that this player went out of. */
let left = null;

const send = (message, to) => weave.sendRemoteSignal(encode(message), to.map((a) => decodeHashFromBase64(a))).catch((e) => console.warn('[Ironhold] A message was not sent', e));
const party = () => Object.keys(online).filter((a) => a !== me && online[a].status !== 'offline');

/** The nickname in the party, asked for once a player is first seen. */
function nameOf(agent) {
  if (agent === me) return 'You';
  if (!names.has(agent)) {
    names.set(agent, undefined);
    weave.renderInfo.profilesClient
      .getAgentProfile(decodeHashFromBase64(agent))
      .then((p) => (p ? names.set(agent, p.entry.nickname) : names.delete(agent)), () => names.delete(agent))
      .then(render);
  }
  return names.get(agent) || 'A party member';
}

// ---- The match ----

async function sitDown(match) {
  const game = gameMode(Modes, match.mode);
  if (!game) { problem = 'This version of Ironhold does not have that mode. Update the game.'; return; }
  if (!weave.realtime) { problem = 'This version of Game Hub cannot connect players.'; return; }
  relay = new Worker('relay.js');
  relay.onmessage = ({ data }) => {
    const seat = Number(data.player.slice(1)) - 1;
    if (data.event === 'state' && data.state === 'connected') table?.link(seat);
    if (data.event === 'state' && data.state === 'closed') lost(seat);
    render();
  };
  hosting = joined = null;
  table = new Table(match, game, myKey, match.version || GAME_VERSION);
  await tick();
}

function standUp() {
  for (const seat of Object.keys(sessions)) drop(seat);
  relay?.terminate();
  relay = table = round = null;
  problem = '';
}
function drop(seat) {
  const old = sessions[seat];
  delete sessions[seat];
  old?.session?.close().catch(() => {});
}
/** A connection that ended. While a match is on, the game itself says so. */
function lost(seat) {
  drop(seat);
  table?.forget(seat);
}

/** Opens a connection to everyone who is here, and answers theirs. */
async function connectAll(now) {
  await Promise.all(table.others.map(async (seat) => {
    if (!table.isHere(seat, now)) return;
    const { instance } = table.heard[seat];
    if (sessions[seat] && sessions[seat].instance !== instance) drop(seat);
    const mine = (sessions[seat] ??= { instance });
    if (!mine.opening) {
      mine.opening = true;
      const [a, b] = [Math.min(seat, table.seat), Math.max(seat, table.seat)];
      // Strangers never get an address, even from someone who shares it with their party.
      mine.session = await weave.realtime.open({ match: `${table.match.id}-${a}${b}`, relayOnly: !table.match.party });
      if (sessions[seat] !== mine) return void mine.session.close().catch(() => {});
      const port = mine.session.takePort();
      relay.postMessage({ type: 'link', player: `p${seat + 1}` }, [port]);
      table.offer(seat, mine.session.offer);
    }
    const offer = mine.session && table.offerFrom(seat);
    if (offer && !mine.answered) {
      mine.answered = true;
      const { agent } = await mine.session.connect(offer);
      // The hub has checked the key, so nobody can sit in somebody else's place.
      if (agent !== table.match.players[seat]) { drop(seat); throw new Error('somebody else answered'); }
    }
  }));
}

/** Signs the deal if everyone keeps a career, and opens the game once all have answered. */
async function followDeal() {
  const { deal } = table;
  if (!deal || frame) return;
  const n = table.mine.round;
  if (!round) {
    round = { n, signed: null, over: false };
    let signature = null;
    if (deal.terms && table.agrees(deal))
      signature = await weave.signedResults.sign(deal.terms).catch((e) => (console.warn('[Ironhold] The match was not signed', e), null));
    table?.answer(signature);
  }
  const signatures = table?.signatures;
  if (signatures === undefined || frame || round.opening) return;
  round.opening = true;
  if (signatures)
    round.signed = await weave.signedResults.start({ terms: deal.terms, signatures }).catch((e) => (console.warn('[Ironhold] The match was not recorded', e), null));
  if (!table) return;
  round.startedAt = Date.now();
  table.begin();
  openGame(Maps.has(deal.map) ? deal.map : 'yard');
}

function openGame(where) {
  const { match, mine } = table;
  const room = Maps.roomFor(where, `${match.id.slice(0, 16)}-${mine.round}`);
  window.ironholdHub = {
    names: Object.fromEntries(match.players.map((agent, i) => [`p${i + 1}`, match.names?.[i] || nameOf(agent)])),
    /** The connections to all players, for whichever side of the game runs the match. */
    attach() { const { port1, port2 } = new MessageChannel(); relay.postMessage({ type: 'attach' }, [port2]); return port1; },
    finished: (result) => void finished(result),
    again,
    record: myKey ? () => weave.signedResults.record() : undefined,
  };
  frame = document.createElement('iframe');
  frame.title = 'Operation Ironhold';
  frame.allow = 'fullscreen; autoplay';
  frame.src = gameUrl(table, room);
  frame.addEventListener('load', () => {
    frame?.focus();
    // While the game has the mouse, the button cannot be clicked and only covers the score.
    const page = frame?.contentDocument;
    page?.addEventListener('pointerlockchange', () => { $('leave').hidden = !frame || !!page.pointerLockElement; });
  });
  $('lobby').hidden = true;
  $('leave').hidden = false;
  document.body.prepend(frame);
}
function closeGame() {
  frame?.remove();
  frame = null;
  relay?.postMessage({ type: 'attach' });
  $('lobby').hidden = false;
  $('leave').hidden = true;
}

/** Keeps the result: signed for the career, and in the hub's own match history. */
async function finished({ guns, ...result }) {
  if (!round || round.over) return;
  const { match, game } = table, { signed, startedAt, n } = round;
  round.over = true;
  const jobs = [];
  if (signed) jobs.push(weave.signedResults.report({ match_hash: signed, result, guns }));
  const places = placesOf(game, result);
  if (places && weave.reportMatch)
    jobs.push(weave.reportMatch({ matchId: `${match.id}-${n}`, startedAt, players: match.players.map((agent, i) => ({ agent: decodeHashFromBase64(agent), place: places[i] })) }));
  for (const { status, reason } of await Promise.allSettled(jobs)) if (status === 'rejected') console.warn('[Ironhold] A result was not kept', reason);
}
function again() {
  closeGame();
  round = null;
  table.nextRound();
  void tick();
}
async function leave() {
  // With two the match is over for both, so both say the same. With more, the others play on,
  // and their result can be confirmed here later.
  if (round && frame && !round.over && table.count === 2) await finished({ ending: 'cut_short', kills: [], points: [], guns: [] });
  left = table && !table.match.party ? { id: table.match.id } : null;
  closeGame();
  standUp();
  void findUnreported();
  render();
}

// ---- Without a match from the hub: party members arrange one here ----

function hostHere(mode) {
  hosting = { id: randomHex(16), mode, players: [me] };
  render();
  void tick();
}
function hearParty(m, from, now) {
  if (m.type === 'open' && isText(m.id) && gameMode(Modes, m.mode) && Array.isArray(m.players) && m.players[0] === from) offers.set(from, { id: m.id, mode: m.mode, players: m.players, at: now });
  else if (m.type === 'gone') offers.delete(from);
  else if (m.type === 'join' && hosting?.id === m.id) {
    const [, most] = sizeOf(gameMode(Modes, hosting.mode));
    if (!hosting.players.includes(from) && hosting.players.length < most) hosting.players.push(from);
    if (hosting.players.length === most) startHere();
  } else if (m.type === 'sit' && joined?.id === m.id && joined.host === from && Array.isArray(m.players) && m.players.includes(me) && !table)
    void sitDown({ id: m.id, mode: joined.mode, players: m.players, seat: m.players.indexOf(me), party: true });
}
const isText = (v) => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
function startHere() {
  const { id, mode, players } = hosting;
  void sitDown({ id, mode, players, seat: 0, party: true });
}

// ---- Every second ----

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  const now = Date.now();
  try {
    if (!table) {
      // The career may have started since the game was opened.
      myKey = (await weave.signedResults?.key().catch(() => null)) ?? null;
      const match = await weave.openMatch?.();
      if (!match || match.id !== left?.id) left = null;
      if (match && !left && !table) await sitDown({ ...match, players: match.players.map((p) => encodeHashToBase64(p)) });
    }
    if (table) {
      const others = table.others.map((s) => table.match.players[s]);
      if (table.match.party && table.seat === 0 && !table.complete) void send({ type: 'sit', from: me, id: table.match.id, players: table.match.players }, others);
      await connectAll(now);
      if (table) await followDeal();
      if (table && !(frame && table.allBegun)) void send({ type: 'table', ...table.said() }, others);
    } else {
      for (const [host, o] of offers) if (now - o.at > SILENT_MS) offers.delete(host);
      if (joined && !offers.has(joined.host)) joined = null;
      if (hosting) void send({ type: 'open', from: me, ...hosting }, party());
      if (joined) void send({ type: 'join', from: me, id: joined.id }, [joined.host]);
    }
    stuck = false;
  } catch (e) {
    console.error('[Ironhold]', e);
    stuck = true;
    problem = String(e?.message || e);
  }
  ticking = false;
  render();
}

function hear(payload) {
  let m;
  try { m = decode(payload); } catch { return; }
  const now = Date.now();
  if (m?.type === 'table') { if (table?.hear(m, now) && !ticking) void tick(); }
  else if (m && party().includes(m.from)) { hearParty(m, m.from, now); render(); }
}

// ---- Matches that were left before the end ----

let unreported = [];
async function findUnreported() {
  unreported = myKey ? await weave.signedResults.unreported().catch(() => []) : [];
  render();
}
async function confirmLeft(m) {
  await weave.signedResults.report({ match_hash: m.match_hash, result: m.result, guns: [] });
  await findUnreported();
}

// ---- The screen ----

function row(text, { detail = '', cls = '', label, action }) {
  const li = document.createElement('li'), span = document.createElement('span');
  li.className = cls;
  span.textContent = text;
  li.append(span);
  if (detail) { const small = document.createElement('small'); small.textContent = detail; li.append(small); }
  if (label) li.append(button(label, action));
  return li;
}
function button(label, action, pressed) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
  b.addEventListener('click', () => { try { Promise.resolve(action()).catch(fail); } catch (e) { fail(e); } });
  return b;
}
const fail = (e) => { problem = String(e?.message || e); render(); };

const PRIVACY = 'Signed results are public, but without names: the players of a match learn which results key is yours.';
function view() {
  if (table) {
    const { match, game, seat } = table, now = Date.now(), ready = table.complete, first = nameOf(match.players[0]);
    const players = match.players.map((agent, i) => {
      const linked = i === seat || table.mine.linked.includes(i), back = i === seat || table.isBack(i);
      const detail = i === seat ? '' : !table.isHere(i, now) ? 'Has not opened the game' : !linked ? 'Connecting…' : back ? 'Ready' : 'Still in the last match';
      return { text: i === seat ? `${match.names?.[i] || 'You'}${match.names ? ' (you)' : ''}` : match.names?.[i] || nameOf(agent), detail, cls: linked && back ? 'ready' : '' };
    });
    const message = table.deal ? 'Starting…' : !ready ? 'Connecting the players…' : seat === 0 ? 'Everyone is here. Pick a map and start.' : `${match.names?.[0] || first} picks the map and starts.`;
    const note = !ready ? '' : table.counts ? `This match counts for careers. ${PRIVACY}`
      : myKey ? 'This match will not count for careers, because not everyone in it has started one.' : 'To have matches count, start your career on the Career page of Game Hub.';
    return { message: `${game.name}. ${message}`, players, note, heading: seat === 0 && !table.deal ? 'MAP' : '',
      choices: table.deal ? [] : [...(seat === 0 ? Maps.LIST.map((m) => ({ label: m.name, pressed: m.id === map, action: () => { map = m.id; render(); } })) : []), { label: 'Leave', action: leave }],
      go: seat === 0 && ready && !table.deal ? { label: 'Start', action: () => { table.dealOut(map, Date.now()); void tick(); } } : null };
  }
  if (hosting) {
    const game = gameMode(Modes, hosting.mode), [least, most] = sizeOf(game), n = hosting.players.length;
    return { message: `${game.name}. Waiting for players: ${n} of ${most}.`, players: hosting.players.map((a) => ({ text: nameOf(a), cls: 'ready' })), note: 'Others in your party see this match when they open Ironhold.',
      go: n >= least && n < most ? { label: `Start with ${n}`, action: startHere } : null, choices: [{ label: 'Cancel', action: () => { void send({ type: 'gone', from: me }, party()); hosting = null; render(); } }] };
  }
  const open = [...offers].map(([host, o]) => {
    const waiting = joined?.id === o.id;
    return { text: `${nameOf(host)}: ${gameMode(Modes, o.mode).name}`, detail: waiting ? 'Waiting for the start' : '', cls: waiting ? 'ready' : 'asks',
      ...(waiting ? {} : { label: 'Join', action: () => { joined = { host, id: o.id, mode: o.mode }; return tick(); } }) };
  });
  const many = party().length;
  if (left) return { message: 'You left the match.', players: [], note: '', choices: [{ label: 'Back to the match', action: () => { left = null; return tick(); } }] };
  return { message: open.length ? 'Join a match, or open one.' : many ? 'Open a match for your party.' : 'Nobody else in this party is online. You can find players under Open matches in Game Hub.', players: open, note: '',
    heading: many ? 'OPEN A MATCH' : '', choices: many ? Modes.LIST.filter((m) => sizeOf(m)[0] <= many + 1).map((m) => ({ label: m.name, action: () => hostHere(hubMode(m.id)) })) : [] };
}
const describe = (m) => {
  const game = gameMode(Modes, m.mode), { ending, points } = m.result, day = new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const mine = points[m.seat], best = Math.max(...points.filter((_, i) => i !== m.seat), 0);
  return `${game?.name || m.mode}, ${day}: ${ending === 'cut_short' ? 'cut short' : ending !== 'finished' ? ending : game && isTogether(game) ? `wave ${mine}` : `${mine} – ${best}`}`;
};

let drawn = '';
function render() {
  if (!weave || frame) return;
  const v = view(), text = problem && (stuck || !table) ? `${problem}` : v.message;
  // Redraw only on a change, or a button could be replaced under the pointer.
  const state = JSON.stringify([v, text, unreported.length, map]);
  if (state === drawn) return;
  drawn = state;
  $('message').textContent = text;
  $('players').replaceChildren(...v.players.map(({ text: t, ...rest }) => row(t, rest)));
  $('heading').textContent = v.heading || '';
  $('heading').hidden = !v.heading;
  $('choices').replaceChildren(...(v.choices || []).map((c) => button(c.label, c.action, c.pressed)));
  $('go').hidden = !v.go;
  if (v.go) { $('go').textContent = v.go.label; $('go').onclick = v.go.action; }
  $('note').textContent = v.note;
  $('unreported').hidden = !!table || !unreported.length;
  $('unreported').replaceChildren(...unreported.map((m) => row(describe(m), { cls: 'asks', detail: 'You left early', label: 'Confirm', action: () => confirmLeft(m) })));
}

$('leave').addEventListener('click', () => void leave());
try {
  weave = await WeaveClient.connect(services);
  if (weave.renderInfo.type !== 'applet-view' || weave.renderInfo.view.type !== 'main') throw new Error('Open the game itself to play');
  me = encodeHashToBase64(weave.renderInfo.appletClient.myPubKey);
  weave.renderInfo.peerStatusStore.subscribe((value) => { online = value || {}; render(); });
  weave.onRemoteSignal(hear);
  void tick().then(findUnreported);
  setInterval(() => void tick(), TICK_MS);
} catch (e) {
  $('message').textContent = String(e.message || e);
}
