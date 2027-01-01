import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Table, gameMode, gameUrl, hubMode, placesOf, sizeOf, SILENT_MS } from './table.mjs';
const Modes = createRequire(import.meta.url)('../multiplayer/modes.js');
const key = (n) => new Uint8Array(39).fill(n + 1), signature = (n) => new Uint8Array(64).fill(n + 1);

/** All players of a match, each with their own table. */
function sit(mode, count, keys = Array.from({ length: count }, (_, i) => key(i))) {
  const players = Array.from({ length: count }, (_, i) => `agent${i}`), game = gameMode(Modes, mode);
  const tables = players.map((_, seat) => new Table({ id: 'ab'.repeat(16), mode, players, names: players, seat }, game, keys[seat], '4.7'));
  let now = 0;
  const tell = () => { now += 1000; for (const a of tables) for (const b of tables) if (a !== b) b.hear(structuredClone(a.said()), now); };
  const connect = () => {
    tell();
    for (const t of tables) for (const s of t.others) t.offer(s, `offer ${t.seat}-${s}`);
    tell();
    for (const t of tables) for (const s of t.others) { assert.equal(t.offerFrom(s), `offer ${s}-${t.seat}`); t.link(s); }
    tell();
  };
  return { tables, tell, connect, get now() { return now; } };
}

test('every mode of the game has a name in the hub, and back', () => {
  for (const m of Modes.LIST) assert.equal(gameMode(Modes, hubMode(m.id)), m);
  assert.deepEqual(['duel', 'hold', 'free_for_all', 'hunted', 'survival', 'coop'].map((m) => sizeOf(gameMode(Modes, m))), [[2, 2], [4, 4], [3, 4], [3, 4], [2, 4], [2, 2]]);
});
test('four players connect, sign and start together', () => {
  const s = sit('hold', 4), [host, ...rest] = s.tables;
  s.tell();
  assert.equal(host.complete, false);
  s.connect();
  assert.ok(s.tables.every((t) => t.complete && t.counts && !t.deal));
  host.dealOut('depot', 1_800_000_000_000);
  s.tell();
  const { deal } = rest[2];
  assert.deepEqual(deal, host.deal);
  assert.equal(deal.terms.kind, 'versus');
  assert.deepEqual(deal.terms.teams, [0, 1, 0, 1]);
  assert.match(deal.terms.match_id, /^[0-9a-f]{32}$/);
  for (const t of s.tables) { assert.ok(t.agrees(deal)); assert.equal(t.signatures, undefined); t.answer(signature(t.seat)); }
  s.tell();
  for (const t of s.tables) { assert.deepEqual(t.signatures, [0, 1, 2, 3].map(signature)); t.begin(); }
  assert.equal(host.allBegun, false);
  s.tell();
  assert.ok(host.allBegun);
  // Another round needs everyone back, and a deal of its own.
  host.nextRound(); s.tell();
  assert.equal(host.complete, false);
  rest.forEach((t) => t.nextRound()); s.tell();
  assert.ok(s.tables.every((t) => t.complete && !t.deal && t.signatures === undefined));
});
test('a player who left in the middle of a round waits for the next one', () => {
  const s = sit('duel', 2), [a, b] = s.tables;
  s.connect(); a.dealOut('yard', 1); s.tell();
  for (const t of s.tables) { t.answer(signature(t.seat)); t.begin(); }
  s.tell();
  const again = new Table(b.match, b.game, key(1), '4.7'), tell = () => { a.hear(again.said(), s.now); again.hear(a.said(), s.now); };
  tell(); a.link(1); again.link(0); tell();
  assert.ok(!again.deal && !again.complete && !a.complete);
  a.nextRound(); tell(); tell();
  assert.equal(again.mine.round, 2);
  assert.ok(a.complete && again.complete);
});
test('without a career, or without a signature, the match is played but does not count', () => {
  const s = sit('duel', 2, [key(0), null]), [a, b] = s.tables;
  s.connect();
  assert.equal(a.counts, false);
  a.dealOut('yard', 1); s.tell();
  assert.equal(b.deal.terms, null);
  assert.equal(b.agrees(b.deal), false);
  for (const t of s.tables) t.answer(null);
  s.tell();
  assert.equal(a.signatures, null);
});
test('nobody signs terms that say something else', () => {
  const s = sit('duel', 2), [a, b] = s.tables;
  s.connect(); a.dealOut('yard', 1); s.tell();
  const change = (by) => ({ ...b.deal, terms: { ...b.deal.terms, ...by } });
  assert.ok(b.agrees(b.deal));
  for (const by of [{ mode: 'teams' }, { kind: 'together' }, { players: [key(0), key(5)] }, { players: [key(0)] }, { teams: [0, 1] }, { game_version: '1' }])
    assert.equal(b.agrees(change(by)), false, JSON.stringify(by));
});
test('a player who opens the game again gets new connections, and silence is noticed', () => {
  const s = sit('duel', 2), [a, b] = s.tables;
  s.connect();
  const again = new Table(b.match, b.game, key(1), '4.7');
  a.hear(again.said(), s.now);
  assert.equal(a.complete, false);
  assert.deepEqual([a.mine.linked, a.mine.offers], [[], {}]);
  again.hear(a.said(), s.now);
  assert.equal(again.offerFrom(0), undefined);
  assert.ok(a.isHere(1, s.now + SILENT_MS - 1) && !a.isHere(1, s.now + SILENT_MS));
  const { seat, ...rest } = a.said();
  for (const bad of [null, {}, { seat: 9, ...rest }, { ...a.said(), match: 'x' }, { ...a.said(), key: 'k' }, { ...a.said(), offers: null }])
    assert.equal(again.hear(bad, 1), false);
});
test('the game opens with the players, sides and rules of the match', () => {
  const q = (mode, count, seat) => {
    const t = sit(mode, count).tables[seat];
    return Object.fromEntries(new URL(gameUrl(t, 'depot-1'), 'http://x').searchParams);
  };
  assert.deepEqual(q('duel', 2, 1), { localmp: 'client', mode: 'pvp', rules: 'duel', transport: 'hub', room: 'depot-1' });
  assert.deepEqual(q('case', 4, 2), { localmp: 'client', mode: 'pvp', rules: 'case', transport: 'hub', room: 'depot-1', players: '4', you: 'p3', order: 'p1,p2,p3,p4', teams: '0101' });
  assert.equal(q('coop', 2, 0).mode, 'coop');
  assert.equal(q('survival', 2, 1).players, '2');
});
test('places for the match history', () => {
  const places = (mode, points, ending = 'finished') => placesOf(gameMode(Modes, mode), { ending, points });
  assert.deepEqual(places('free_for_all', [5, 9, 5, 2]), [2, 1, 2, 3]);
  assert.deepEqual(places('teams', [7, 20, 7, 20]), [2, 1, 2, 1]);
  assert.equal(places('survival', [7, 7]), undefined);
  assert.equal(places('duel', [], 'cut_short'), undefined);
});
