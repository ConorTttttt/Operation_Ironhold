import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptanceOf, CHALLENGE_MS, challengesFor, gameUrl, newMatch, readNote, roleOf, writeNote } from './lobby.mjs';

const match = newMatch();
const note = (author, to, kind = 'challenge', at = 1000, m = match) =>
  readNote(writeNote({ kind, match: m, to, offer: 'offer-of-' + author }), author, at);

test('a challenge reaches only the player it names', () => {
  const notes = [note('ada', 'bo')];
  assert.deepEqual(challengesFor(notes, 'bo', 2000).map((n) => n.author), ['ada']);
  assert.deepEqual(challengesFor(notes, 'cy', 2000), []);
  assert.deepEqual(challengesFor(notes, 'ada', 2000), []);
});
test('an old, replaced or accepted challenge is not shown', () => {
  assert.deepEqual(challengesFor([note('ada', 'bo')], 'bo', 1000 + CHALLENGE_MS), []);
  assert.deepEqual(challengesFor([note('ada', 'bo'), note('ada', 'cy', 'challenge', 1500)], 'bo', 2000), []);
  const again = newMatch();
  const both = [note('ada', 'bo', 'challenge', 1500, again), note('ada', 'bo')];
  assert.deepEqual(challengesFor(both, 'bo', 2000).map((n) => n.match), [again]);
  assert.deepEqual(challengesFor([note('ada', 'bo'), note('bo', 'ada', 'accept', 1200)], 'bo', 2000), []);
});
test('only the challenged player can accept', () => {
  const mine = { match, me: 'ada', them: 'bo' };
  assert.equal(acceptanceOf([note('cy', 'ada', 'accept')], mine), undefined);
  assert.equal(acceptanceOf([note('bo', 'ada', 'accept', 1000, newMatch())], mine), undefined);
  assert.equal(acceptanceOf([note('bo', 'ada', 'accept')], mine).offer, 'offer-of-bo');
});
test('other posts and damaged notes are skipped', () => {
  for (const post of [{ title: 'hello', content: '{}' }, { title: 'ironhold/1', content: '{' }, { title: 'ironhold/1', content: 'null' },
    writeNote({ kind: 'challenge', match: '../x', to: 'bo', offer: 'o' })]) assert.equal(readNote(post, 'ada', 1), undefined);
});
test('the two players get opposite roles and the same room, which the game accepts', () => {
  assert.deepEqual([roleOf('ada', 'bo'), roleOf('bo', 'ada')], ['host', 'client']);
  const q = new URL(gameUrl({ role: 'host', match }), 'http://x').searchParams;
  assert.match(q.get('room'), /^[A-Za-z0-9_-]{1,32}$/);
  assert.equal(q.get('room'), match);
});
