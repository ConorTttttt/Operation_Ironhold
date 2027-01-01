// What the players of one match tell each other before it starts. Everyone repeats all they
// have to say every second, over signals that Holochain delivers and never stores, so nothing
// has to arrive in order or at all. The offers in it hold the players' addresses: they go only
// to the other players of the match.
//
//   1. Everyone who is here offers every other player a connection, and accepts theirs.
//   2. The first player picks the map and deals: that is round 1.
//   3. If all of them keep a career, everyone signs the terms of the match first.
//   4. Everyone opens the game once all have answered the deal.

/** Ironhold's own mode for each name that Game Hub and the signed results use. */
const GAME_MODES = { duel: 'pvp', gun_game: 'gungame', free_for_all: 'ffa' };
export const gameMode = (Modes, mode) => Modes.get(GAME_MODES[mode] || mode);
/** And the other way round. */
export const hubMode = (id) => Object.keys(GAME_MODES).find((m) => GAME_MODES[m] === id) || id;
export const isTogether = (game) => game.sides === 'squad' || game.id === 'coop';
/** Seats 0 and 2 play 1 and 3, as Game Hub arranges them. */
export const teamsOf = (game, count) => (game.sides === 'teams' ? Array.from({ length: count }, (_, i) => i % 2) : []);
/** How many can play a mode with people only. */
export const sizeOf = (game) =>
  game.sides === 'pair' ? [2, 2] : game.sides === 'teams' ? [4, 4] : [Math.max(2, game.least), 4];

export const randomHex = (bytes) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');

const isText = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;
const isBytes = (v, size) => v instanceof Uint8Array && v.length === size;
const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const KEY = 39, SIGNATURE = 64;
/** No message for this long: that player has closed the game, or is not there yet. */
export const SILENT_MS = 6000;

/** One player's side of the table. It decides; start.mjs does what it says. */
export class Table {
  /** match: {id, players, names, seat, mode}. game: its entry in modes.js. key: this player's in the signed results, or null. */
  constructor(match, game, key, version) {
    Object.assign(this, { match, game, version, seat: match.seat, count: match.players.length, heard: {} });
    this.mine = { instance: randomHex(8), key, round: 1, offers: {}, linked: [], deal: null, answer: null, begun: 0 };
  }
  get others() {
    return this.match.players.map((_, i) => i).filter((i) => i !== this.seat);
  }
  said() {
    return { v: 1, match: this.match.id, seat: this.seat, ...this.mine };
  }
  /** Takes in what another player says. Anything malformed, old or for another match is ignored. */
  hear(m, now) {
    if (m?.v !== 1 || m.match !== this.match.id || !this.others.includes(m.seat)) return false;
    const fits =
      isText(m.instance, 32) && (m.key === null || isBytes(m.key, KEY)) && Number.isSafeInteger(m.round) &&
      typeof m.offers === 'object' && m.offers && Array.isArray(m.linked) && Number.isSafeInteger(m.begun);
    if (!fits) return false;
    const before = this.heard[m.seat];
    // They opened the game again: what was between us is over.
    if (before && before.instance !== m.instance) this.forget(m.seat);
    this.heard[m.seat] = { ...m, at: now };
    // I came back, and the others are further.
    if (m.round > this.mine.round && !this.mine.answer) Object.assign(this.mine, { round: m.round, deal: null });
    return true;
  }
  forget(seat) {
    delete this.mine.offers[seat];
    this.mine.linked = this.mine.linked.filter((s) => s !== seat);
  }
  isHere(seat, now) {
    return !!this.heard[seat] && now - this.heard[seat].at < SILENT_MS;
  }
  /** The offer that this player made to me as I am now. */
  offerFrom(seat) {
    const o = this.heard[seat]?.offers[this.seat];
    return o && o.to === this.mine.instance && isText(o.offer, 8192) ? o.offer : undefined;
  }
  offer(seat, offer) {
    this.mine.offers[seat] = { to: this.heard[seat].instance, offer };
  }
  link(seat) {
    if (!this.mine.linked.includes(seat)) this.mine.linked.push(seat);
  }
  /** Is this player in the same round as I am, and not in the game already? */
  isBack(seat) {
    const said = this.heard[seat];
    return !!said && said.round === this.mine.round && said.begun < said.round;
  }
  /** Everyone is connected to everyone, and back from the last round. */
  get complete() {
    const all = (linked) => linked.length === this.count - 1;
    return this.mine.begun < this.mine.round && all(this.mine.linked) && this.others.every((s) => this.isBack(s) && all(this.heard[s].linked));
  }
  /** Whether this match can go into the signed results: everyone keeps a career. */
  get counts() {
    return !!this.mine.key && this.others.every((s) => this.heard[s]?.key);
  }
  keyOf(seat) {
    return seat === this.seat ? this.mine.key : this.heard[seat]?.key;
  }
  /** The first player starts the round. */
  dealOut(map, now) {
    const { mode, players } = this.match, { game, count } = this;
    const terms = this.counts && {
      match_id: randomHex(16), mode, kind: isTogether(game) ? 'together' : 'versus', game_version: this.version,
      started_at: now * 1000, players: players.map((_, seat) => this.keyOf(seat)), teams: teamsOf(game, count),
    };
    const to = players.map((_, seat) => (seat === this.seat ? this.mine : this.heard[seat]).instance);
    this.mine.deal = { round: this.mine.round, to, map, terms: terms || null };
  }
  /** This round's deal, once it is there. One from before I came back is not for me. */
  get deal() {
    const deal = this.seat === 0 ? this.mine.deal : this.heard[0]?.deal;
    return deal && deal.round === this.mine.round && deal.to?.[this.seat] === this.mine.instance && typeof deal.map === 'string' ? deal : null;
  }
  /** Do the terms say what I know of this match? Only then do I sign them. */
  agrees({ terms }) {
    if (!terms || !this.counts) return false;
    const teams = teamsOf(this.game, this.count);
    return (
      terms.mode === this.match.mode && terms.kind === (isTogether(this.game) ? 'together' : 'versus') &&
      terms.game_version === this.version && Array.isArray(terms.players) && terms.players.length === this.count &&
      terms.players.every((k, seat) => isBytes(k, KEY) && sameBytes(k, this.keyOf(seat))) &&
      Array.isArray(terms.teams) && sameBytes(terms.teams, teams)
    );
  }
  /** signature: mine under the terms, or null to play without a signed result. */
  answer(signature) {
    this.mine.answer = { round: this.mine.round, signature };
  }
  /** Everyone's signature, null when somebody gave none, or undefined while an answer is missing. */
  get signatures() {
    const answers = this.match.players.map((_, s) => (s === this.seat ? this.mine.answer : this.heard[s]?.answer));
    if (!answers.every((a) => a?.round === this.mine.round)) return undefined;
    const signed = answers.map((a) => a.signature);
    return signed.every((s) => isBytes(s, SIGNATURE)) ? signed : null;
  }
  begin() {
    this.mine.begun = this.mine.round;
  }
  /** While somebody may still be missing an answer, I go on repeating mine. */
  get allBegun() {
    return this.others.every((s) => this.heard[s]?.begun >= this.mine.round);
  }
  nextRound() {
    Object.assign(this.mine, { round: this.mine.round + 1, deal: null, answer: null });
  }
}

/** The address of the game itself for this round. */
export function gameUrl({ match, game, mine }, room) {
  const count = match.players.length, ids = match.players.map((_, i) => `p${i + 1}`);
  const q = new URLSearchParams({ localmp: match.seat ? 'client' : 'host', mode: isTogether(game) ? 'coop' : 'pvp', rules: game.rules, transport: 'hub', room });
  if (count > 2 || game.sides === 'squad') {
    q.set('players', count);
    q.set('you', ids[match.seat]);
    q.set('order', ids.join());
    if (game.sides === 'teams') q.set('teams', teamsOf(game, count).join(''));
  }
  return 'game.html?' + q;
}

/** The place of each player, for Game Hub's own match history. Undefined when nobody won or lost. */
export function placesOf(game, { ending, points }) {
  if (ending !== 'finished' || isTogether(game)) return undefined;
  return points.map((p) => 1 + new Set(points.filter((other) => other > p)).size);
}
