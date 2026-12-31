import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OpenMatches, TICK_MS } from '../open-matches.mjs';
import { cleanNickname, parseMessage, parseRoster } from '../messages.mjs';

const key = (name, kind = 'lobby') => 'uhCAk' + `${kind}-${name}-`.padEnd(48, 'x');
const keysOf = (name) => ({ game: key(name, 'game'), records: key(name, 'records') });

/** A lobby in memory. `lose(from, to, message)` drops messages. */
function lobby({ lose = () => false } = {}) {
  const players = new Map(), sent = [], net = { now: 0, players, sent, lose };
  net.settle = async () => { for (let i = 0; i < 60; i++) await null; await new Promise(setImmediate); };
  net.add = (name, { version = '1.0', invite, blocked = [] } = {}) => {
    const me = key(name), p = { name, key: me, there: true, seats: [], starts: [], blocked };
    p.m = new OpenMatches({
      me: () => me, nickname: () => name, version, now: () => net.now, blocked: () => p.blocked,
      lobby: {
        audience: async () => [...players.keys()].filter((k) => k !== me),
        send: async (content, to) => {
          for (const agent of to) {
            const message = JSON.parse(content);
            sent.push({ from: name, to: players.get(agent)?.name, ...message });
            if (p.there && players.get(agent)?.there && !net.lose(name, players.get(agent).name, message))
              queueMicrotask(() => players.get(agent).m.receive(me, content));
          }
        },
      },
      on: { seat: (i) => { p.seats.push(i); if (p.autoReady !== false) void p.m.ready(keysOf(name)); }, start: (s) => p.starts.push(s) },
    });
    p.host = (mode, more) => p.m.host({ mode, keys: keysOf(name), invite: invite ?? (async () => 'invite-of-' + name), ...more });
    p.join = async (host) => { const m = p.m.matches.find((x) => x.nickname === host.name); assert.ok(m, `${name} sees ${host.name}'s match`); await p.m.join(m); };
    players.set(me, p);
    return p;
  };
  net.pass = async (ms) => {
    for (const end = net.now + ms; net.now < end;) {
      net.now += TICK_MS;
      for (const p of players.values()) if (p.there) await p.m.tick();
      await net.settle();
    }
  };
  return net;
}
const same = (players) => {
  for (const p of players) assert.equal(p.starts.length, 1, `${p.name} starts once`);
  assert.equal(new Set(players.map((p) => p.starts[0].roster)).size, 1, 'the roster is the same text for all');
  return parseRoster(players[0].starts[0].roster);
};

for (const mode of ['duel', 'gun_game', 'coop'])
  test(`${mode}: a player joins from the list, and both start with the same roster`, async () => {
    const net = lobby(), ada = net.add('ada'), bo = net.add('bo');
    const id = await ada.host(mode);
    await net.settle();
    assert.deepEqual(bo.m.matches.map((m) => [m.mode, m.taken, m.most, m.full, m.sameVersion]), [[mode, 1, 2, false, true]]);
    await bo.join(ada);
    await net.settle();
    const roster = same([ada, bo]);
    assert.deepEqual(roster, { id, mode, version: '1.0', players: [keysOf('ada').records, keysOf('bo').records] });
    assert.deepEqual([ada.starts[0].seat, bo.starts[0].seat], [0, 1]);
    assert.deepEqual(bo.starts[0].gameKeys, [keysOf('ada').game, keysOf('bo').game]);
    assert.deepEqual(bo.m.matches, []);
  });

test('2v2 begins with four; free-for-all can begin with three', async () => {
  const net = lobby(), [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map((n) => net.add(n));
  await a.host('teams');
  await net.settle();
  for (const p of [b, c]) { await p.join(a); await net.settle(); }
  assert.equal(a.m.hosting.canStart, false);
  await assert.rejects(a.m.start());
  await d.join(a);
  await net.settle();
  assert.equal(same([a, b, c, d]).players.length, 4);

  const net2 = lobby(), [f, g, h] = ['f', 'g', 'h'].map((n) => net2.add(n));
  await f.host('free_for_all');
  await net2.settle();
  for (const p of [g, h]) { await p.join(f); await net2.settle(); }
  assert.equal(f.m.hosting.started, false);
  await f.m.start();
  await net2.settle();
  assert.equal(same([f, g, h]).players.length, 3);
  assert.equal(e.starts.length, 0);
});

test('of two who ask for the last place at once, one gets it and the other hears that it is full', async () => {
  const net = lobby(), ada = net.add('ada'), bo = net.add('bo'), cy = net.add('cy');
  await ada.host('duel');
  await net.settle();
  bo.autoReady = cy.autoReady = false;
  await Promise.all([bo.join(ada), cy.join(ada)]);
  await net.settle();
  assert.deepEqual([bo.m.joining.status, cy.m.joining.status], ['seated', 'over']);
  assert.equal(cy.m.joining.reason, 'full');
  assert.equal(cy.m.matches[0].full, true);
  // The place opens again when its player changes their mind.
  await bo.m.leave();
  await net.settle();
  assert.equal(cy.m.matches[0].full, false);
  cy.autoReady = true;
  await cy.join(ada);
  await net.settle();
  assert.deepEqual(same([ada, cy]).players[1], keysOf('cy').records);
});

test('a listing shows nothing that lets anyone connect, and only players with a seat get it', async () => {
  const net = lobby(), ada = net.add('ada'), bo = net.add('bo'), cy = net.add('cy');
  await ada.host('duel');
  await net.settle();
  await bo.join(ada);
  await net.pass(20_000);
  assert.deepEqual(Object.keys(net.sent.find((s) => s.type === 'match-open')).sort(), ['approve', 'from', 'id', 'mode', 'nickname', 'taken', 'to', 'type', 'version']);
  const secret = net.sent.filter((s) => /invite-of|game-|records-/.test(JSON.stringify(s)));
  assert.ok(secret.length >= 3);
  assert.ok(secret.every((s) => s.to !== 'cy'));
  // The host's address is not even made before somebody has a seat.
  const lone = lobby(), di = lone.add('di', { invite: () => assert.fail('made too early') });
  lone.add('eve');
  await di.host('duel');
  await lone.pass(20_000);
});

test('the match of a host who closes it goes at once, of one who vanishes within 40 seconds', async () => {
  const net = lobby(), ada = net.add('ada'), bo = net.add('bo'), cy = net.add('cy');
  await ada.host('duel');
  await bo.host('coop');
  await net.settle();
  assert.equal(cy.m.matches.length, 2);
  await ada.m.stopHosting();
  await net.settle();
  assert.deepEqual(cy.m.matches.map((m) => m.nickname), ['bo']);
  bo.there = false;
  await cy.join(bo);
  await net.pass(20_000);
  assert.equal(cy.m.joining.reason, 'no-answer');
  assert.deepEqual(cy.m.matches, []);
  bo.there = true;
  await net.pass(10_000);
  assert.equal(cy.m.matches.length, 1);
  bo.there = false;
  await net.pass(40_000);
  assert.deepEqual(cy.m.matches, []);
});

test('a listing that is still shown after the match began cannot be joined', async () => {
  const net = lobby({ lose: (_, to, m) => to === 'cy' && m.type === 'match-gone' });
  const ada = net.add('ada'), bo = net.add('bo'), cy = net.add('cy');
  await ada.host('duel');
  await net.settle();
  const old = cy.m.matches[0];
  await bo.join(ada);
  await net.settle();
  await cy.m.join(old);
  await net.settle();
  assert.equal(cy.m.joining.reason, 'gone');
  same([ada, bo]);
});

test('a player who vanishes loses the seat, and a host who vanishes is given up', async () => {
  const net = lobby(), ada = net.add('ada'), bo = net.add('bo'), cy = net.add('cy');
  bo.autoReady = cy.autoReady = false;
  await ada.host('duel');
  await net.settle();
  await bo.join(ada);
  await net.settle();
  bo.there = false;
  await net.pass(35_000);
  assert.deepEqual(ada.m.hosting.players, []);
  await cy.join(ada);
  await net.settle();
  bo.there = true;
  await net.pass(5_000);
  assert.deepEqual([bo.m.joining.status, bo.m.joining.reason], ['over', 'no-answer']);
  assert.equal(cy.m.joining.status, 'seated');
  ada.there = false;
  await net.pass(35_000);
  assert.equal(cy.m.joining.reason, 'no-answer');
});

test('another game version is marked in the list and refused by the host', async () => {
  const net = lobby(), ada = net.add('ada'), bo = net.add('bo', { version: '0.9' });
  await ada.host('duel');
  await net.settle();
  assert.equal(bo.m.matches[0].sameVersion, false);
  await bo.join(ada);
  await net.settle();
  assert.equal(bo.m.joining.reason, 'version');
  assert.deepEqual(bo.seats, []);
});

test('a host can approve each player, and a declined one cannot keep asking', async () => {
  const net = lobby(), ada = net.add('ada'), bo = net.add('bo'), cy = net.add('cy');
  await ada.host('duel', { approve: true });
  await net.settle();
  await bo.join(ada);
  await cy.join(ada);
  await net.pass(30_000);
  assert.deepEqual([bo.m.joining.status, bo.seats.length], ['waiting', 0]);
  await ada.m.decline(bo.key);
  await net.settle();
  assert.equal(bo.m.joining.reason, 'declined');
  await bo.join(ada);
  await net.settle();
  assert.equal(bo.m.joining.reason, 'declined');
  await ada.m.accept(cy.key);
  await net.settle();
  same([ada, cy]);
});

test('blocked players neither see answers nor show up', async () => {
  const net = lobby(), ada = net.add('ada'), bo = net.add('bo');
  await ada.host('duel');
  await net.settle();
  ada.blocked = [bo.key];
  await bo.join(ada);
  await net.pass(20_000);
  assert.deepEqual([ada.m.hosting.players, bo.m.joining.reason], [[], 'no-answer']);
  bo.blocked = [ada.key];
  await net.pass(10_000);
  assert.deepEqual(bo.m.matches, []);
});

test('nobody can close, fill or begin a match that is not theirs', async () => {
  const net = lobby(), ada = net.add('ada'), bo = net.add('bo'), cy = net.add('cy');
  bo.autoReady = false;
  const id = await ada.host('duel');
  await net.settle();
  await bo.join(ada);
  await net.settle();
  const forged = (message) => { for (const p of [ada, bo]) p.m.receive(cy.key, JSON.stringify({ id, ...message })); };
  forged({ type: 'match-gone' });
  forged({ type: 'match-leave' });
  forged({ type: 'match-no', reason: 'gone' });
  forged({ type: 'match-here', keys: keysOf('cy') });
  forged({ type: 'match-start', roster: JSON.stringify({ match_id: id, mode: 'duel', game_version: '1.0', players: [keysOf('cy').records, keysOf('bo').records] }), gameKeys: [keysOf('cy').game, keysOf('bo').game] });
  await net.settle();
  assert.equal(bo.m.joining.status, 'seated');
  assert.equal(bo.m.matches.length, 1);
  assert.equal(ada.m.hosting.players.length, 1);
  assert.equal(bo.starts.length + ada.starts.length, 0);
});

test('a match whose invitation cannot be made is taken off the list', async () => {
  const net = lobby(), ada = net.add('ada', { invite: async () => { throw new Error('no party'); } }), bo = net.add('bo');
  const warn = console.warn;
  console.warn = () => {};
  await ada.host('duel');
  await net.settle();
  await bo.join(ada);
  await net.settle();
  console.warn = warn;
  assert.deepEqual([ada.m.hosting, bo.m.joining.reason, bo.m.matches.length], [undefined, 'failed', 0]);
});

test('with a third of all messages lost, four players still start the same match', async () => {
  // A fixed sequence, so that a failure can be repeated.
  for (let seed = 1; seed <= 20; seed++) {
    let x = seed;
    const net = lobby({ lose: () => (x = (x * 48271) % 2147483647) / 2147483647 < 1 / 3 });
    const all = ['a', 'b', 'c', 'd'].map((n) => net.add(n));
    await all[0].host('teams');
    for (let t = 0; t < 60 && !all.every((p) => p.starts.length); t++) {
      for (const p of all.slice(1)) {
        const seen = p.m.matches.find((m) => !m.full);
        if (seen && [undefined, 'over'].includes(p.m.joining?.status)) await p.m.join(seen);
      }
      await net.pass(5_000);
    }
    assert.equal(same(all).players.length, 4, `seed ${seed}`);
  }
});

test('damaged and foreign messages are dropped', () => {
  const id = 'a'.repeat(32), open = { type: 'match-open', id, mode: 'duel', version: '1', nickname: 'ada', taken: 1 };
  assert.ok(parseMessage(JSON.stringify(open)));
  for (const change of [{ id: 'x' }, { mode: 'toString' }, { mode: 'solo' }, { taken: 3 }, { taken: 0 }, { nickname: ' ' }, { version: '' }, { type: 'constructor' }, { type: 'status' }])
    assert.equal(parseMessage(JSON.stringify({ ...open, ...change })), undefined, JSON.stringify(change));
  for (const text of ['', '{', 'null', '[]', '3', 'x'.repeat(5000), JSON.stringify({ type: 'match-seat', id, invite: 5 })]) assert.equal(parseMessage(text), undefined);
  assert.equal(cleanNickname(' a\u202Eb\n c '), 'ab c');
  const roster = JSON.stringify({ match_id: id, mode: 'duel', game_version: '1', players: [key('a'), key('b')] });
  assert.ok(parseRoster(roster));
  assert.equal(parseRoster(roster.replace('{', '{ ')), undefined);
  assert.equal(parseRoster(JSON.stringify({ match_id: id, mode: 'duel', game_version: '1', players: [key('a'), key('a')] })), undefined);
});
