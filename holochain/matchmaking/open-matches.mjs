// The public list of open matches, seen from one player. A player hosts one match or joins
// one, and sees everybody else's.
//
// The host alone gives out seats, one request after the other, so two players can never
// both get the last one. An open match is repeated while its host is there, and disappears
// from the lists by itself when they are not.
import { goodKeys, MAX_MESSAGE_BYTES, MODES, parseMessage, parseRoster, rosterText } from './messages.mjs';

export const TICK_MS = 5_000;
const LIST_EVERY_MS = 10_000;
/** Three lost messages. */
const LISTED_FOR_MS = 35_000;
const ANSWER_WITHIN_MS = 15_000;
/** How long a player with a seat, or their host, can be silent before the other gives up. */
const SILENT_FOR_MS = 25_000;
const REPEAT_START_FOR_MS = 60_000;
const MAX_LISTED = 100;
/** More open requests than this are more than a person can answer. */
const MAX_ASKING = 20;

const newMatchId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * `lobby`: { audience(): Promise<key[]>, send(content, keys): Promise<void> }, which is what
 * Game Hub's lobby store has. Pass what arrives there to `receive`.
 * `on`: { change(), seat(invite), start({ roster, gameKeys, seat }) }, each optional. `seat` is
 * called once with what it takes to join, and `start` once when the match begins.
 */
export class OpenMatches {
  #lobby; #me; #nickname; #version; #blocked; #on; #now;
  #listed = new Map();
  #hosting; #joining; #timer; #lastListed = -Infinity;

  constructor({ lobby, me, nickname, version, blocked = () => [], on = {}, now = Date.now }) {
    this.#lobby = lobby; this.#me = me; this.#nickname = nickname; this.#version = version;
    this.#blocked = blocked; this.#on = on; this.#now = now;
  }

  // ---- what to show ----

  /** Everybody else's matches, those that I can join now first. */
  get matches() {
    const blocked = this.#blocked();
    return [...this.#listed.values()].filter((m) => !blocked.includes(m.host)).map(({ seenAt, ...m }) => {
      const most = MODES[m.mode].most;
      return { ...m, most, full: m.taken >= most, sameVersion: m.version === this.#version };
    }).sort((a, b) => (a.full || !a.sameVersion) - (b.full || !b.sameVersion) || a.nickname.localeCompare(b.nickname));
  }

  /** My own match, or undefined. */
  get hosting() {
    const h = this.#hosting;
    if (!h) return undefined;
    const players = [...h.guests].map(([agent, g]) => ({ agent, nickname: g.nickname, ready: !!g.keys, gotStart: !!g.gotStart }));
    return { id: h.id, mode: h.mode, started: !!h.start, players, asking: [...h.asking].map(([agent, a]) => ({ agent, nickname: a.nickname })), canStart: this.#canStart() };
  }

  /** The match that I am joining, or undefined. `status` is asking, waiting, seated, started or over. */
  get joining() {
    if (!this.#joining) return undefined;
    const { id, host, status, reason, names } = this.#joining;
    return { id, host, status, reason, names };
  }

  // ---- being there ----

  /** Starts to follow the lobby and asks who has an open match. */
  async open() {
    this.#timer ??= setInterval(() => void this.tick(), TICK_MS);
    this.#timer.unref?.();
    await this.refresh();
  }

  async refresh() {
    await this.#send({ type: 'match-list' }, await this.#audience());
  }

  /** Before Game Hub closes or the player leaves the lobby. */
  async close() {
    clearInterval(this.#timer);
    this.#timer = undefined;
    await Promise.all([this.stopHosting(), this.leave()]);
    this.#listed.clear();
    this.#changed();
  }

  // ---- hosting ----

  /**
   * Opens a match to everybody in the lobby. `keys` are my own. `invite()` makes what a player
   * needs to join, as text, and is called once the first seat is given out. With `approve`, I
   * let each player in myself.
   */
  async host({ mode, keys, invite, approve = false }) {
    if (!Object.hasOwn(MODES, mode)) throw new Error('Unknown kind of match.');
    if (!goodKeys(keys)) throw new Error('A match needs the keys of its host.');
    if (this.#joining && this.#joining.status !== 'over') throw new Error('Leave the other match first.');
    await this.stopHosting();
    this.#hosting = { id: newMatchId(), mode, keys: goodKeys(keys), approve, makeInvite: invite, guests: new Map(), asking: new Map() };
    this.#changed();
    await this.#list();
    return this.#hosting?.id;
  }

  async stopHosting() {
    const h = this.#hosting;
    if (!h) return;
    this.#hosting = undefined;
    this.#changed();
    if (h.start) return;
    await this.#refuse(h, [...h.guests.keys(), ...h.asking.keys()], 'gone');
    await this.#send({ type: 'match-gone', id: h.id }, await this.#audience());
  }

  /** Lets in a player who asked, when I approve each one. */
  async accept(agent) {
    const h = this.#hosting, asked = h?.asking.get(agent);
    if (!asked || h.start) return;
    h.asking.delete(agent);
    if (this.#isFull(h)) await this.#refuse(h, [agent], 'full');
    else await this.#seat(h, agent, asked.nickname);
    this.#changed();
  }

  async decline(agent) {
    const h = this.#hosting;
    if (!h || h.start || !(h.asking.delete(agent) || h.guests.delete(agent))) return;
    (h.declined ??= new Set()).add(agent);
    this.#changed();
    await this.#refuse(h, [agent], 'declined');
    await this.#list();
  }

  /** Begins the match. A full match begins by itself once everybody is ready. */
  async start() {
    if (!this.#canStart()) throw new Error('Not everybody is ready.');
    const h = this.#hosting, guests = [...h.guests];
    const all = [h.keys, ...guests.map(([, g]) => g.keys)];
    const roster = rosterText({ id: h.id, mode: h.mode, version: this.#version, players: all.map((k) => k.records) });
    h.start = { roster, gameKeys: all.map((k) => k.game), at: this.#now() };
    this.#changed();
    this.#on.start?.({ roster, gameKeys: h.start.gameKeys, seat: 0 });
    await Promise.all([this.#repeatStart(h), this.#refuse(h, [...h.asking.keys()], 'gone')]);
    h.asking.clear();
    await this.#send({ type: 'match-gone', id: h.id }, await this.#audience());
  }

  #isFull(h) {
    return h.guests.size + 1 >= MODES[h.mode].most;
  }

  #canStart() {
    const h = this.#hosting;
    if (!h || h.start || h.guests.size + 1 < MODES[h.mode].least) return false;
    return [...h.guests.values()].every((g) => g.keys);
  }

  /** Tells the lobby about my match. */
  async #list(to) {
    const h = this.#hosting;
    if (!h || h.start) return;
    if (!to) this.#lastListed = this.#now();
    const nickname = this.#nickname(), taken = h.guests.size + 1;
    const message = { type: 'match-open', id: h.id, mode: h.mode, version: this.#version, nickname, taken, approve: h.approve };
    const audience = to ?? await this.#audience();
    if (this.#hosting === h && !h.start) await this.#send(message, audience);
  }

  #refuse(h, agents, reason) {
    return this.#send({ type: 'match-no', id: h.id, reason }, agents);
  }

  /** The seat is taken before anything is awaited, so the next request sees it. */
  async #seat(h, agent, nickname) {
    h.guests.set(agent, { nickname, seenAt: this.#now(), keys: undefined });
    this.#changed();
    await Promise.all([this.#sendInvite(h, agent), this.#list()]);
  }

  async #sendInvite(h, agent) {
    let invite;
    try {
      invite = await (h.invite ??= Promise.resolve().then(h.makeInvite));
    } catch (e) {
      if (this.#hosting !== h) return;
      this.#hosting = undefined;
      this.#changed();
      await this.#refuse(h, [...h.guests.keys(), ...h.asking.keys()], 'failed');
      await this.#send({ type: 'match-gone', id: h.id }, await this.#audience());
      throw e;
    }
    // They may have left, or lost the seat, while it was being made.
    if (this.#hosting === h && h.guests.has(agent)) await this.#send({ type: 'match-seat', id: h.id, invite }, [agent]);
  }

  async #receiveAsk(h, from, { nickname, version }) {
    if (h.start) return this.#refuse(h, [from], 'gone');
    if (h.guests.has(from)) return this.#sendInvite(h, from);
    if (h.declined?.has(from)) return this.#refuse(h, [from], 'declined');
    if (version !== this.#version) return this.#refuse(h, [from], 'version');
    if (this.#isFull(h)) return this.#refuse(h, [from], 'full');
    if (!h.approve) return this.#seat(h, from, nickname);
    if (!h.asking.has(from) && h.asking.size >= MAX_ASKING) return undefined;
    h.asking.set(from, { nickname, seenAt: this.#now() });
    this.#changed();
    return this.#send({ type: 'match-wait', id: h.id }, [from]);
  }

  async #free(h, agent) {
    if (h.start || !(h.guests.delete(agent) || h.asking.delete(agent))) return;
    this.#changed();
    await this.#list();
  }

  #repeatStart(h) {
    const { roster, gameKeys } = h.start;
    const waiting = [...h.guests].filter(([, g]) => !g.gotStart).map(([agent]) => agent);
    return this.#send({ type: 'match-start', id: h.id, roster, gameKeys }, waiting);
  }

  // ---- joining ----

  async join({ id, host, mode }) {
    if (this.#hosting && !this.#hosting.start) throw new Error('Close your own match first.');
    await this.leave();
    const now = this.#now();
    this.#joining = { id, host, mode, status: 'asking', askedAt: now, heardAt: now, names: [], keys: undefined };
    this.#changed();
    await this.#ask();
  }

  /** I am in the party with the game and can play. */
  async ready(keys) {
    const j = this.#joining;
    if (j?.status !== 'seated') return;
    if (!goodKeys(keys)) throw new Error('These are not the keys of a player.');
    j.keys = goodKeys(keys);
    await this.#sayHere();
  }

  /** Gives up the seat or the request. */
  async leave() {
    const j = this.#joining;
    if (!j) return;
    this.#joining = undefined;
    this.#changed();
    if (!['over', 'started'].includes(j.status)) await this.#send({ type: 'match-leave', id: j.id }, [j.host]);
  }

  #ask() {
    const { id, host } = this.#joining;
    return this.#send({ type: 'match-ask', id, nickname: this.#nickname(), version: this.#version }, [host]);
  }

  #sayHere() {
    const { id, host, keys } = this.#joining;
    return this.#send({ type: 'match-here', id, keys }, [host]);
  }

  #over(reason) {
    this.#listed.delete(this.#joining.host);
    Object.assign(this.#joining, { status: 'over', reason });
    this.#changed();
  }

  async #receiveFromHost(j, from, message) {
    j.heardAt = this.#now();
    const { status } = j, open = status === 'asking' || status === 'waiting';
    switch (message.type) {
      case 'match-wait':
        if (open) j.status = 'waiting';
        break;
      case 'match-no':
        if (status === 'started') return;
        // The host says so on purpose, so their other matches stay listed.
        Object.assign(j, { status: 'over', reason: message.reason });
        break;
      case 'match-seat':
        if (!open) return;
        j.status = 'seated';
        this.#changed();
        this.#on.seat?.(message.invite);
        return;
      case 'match-lobby':
        if (status === 'seated') j.names = message.names;
        break;
      case 'match-start': {
        if (status !== 'seated' && status !== 'started') return;
        // Only the kind of match that I chose, with me in it under the keys that I gave.
        const roster = parseRoster(message.roster), seat = roster.players.indexOf(j.keys?.records);
        if (seat < 1 || message.gameKeys[seat] !== j.keys.game || roster.version !== this.#version || roster.mode !== j.mode) return;
        await this.#send({ type: 'match-got-start', id: j.id }, [from]);
        if (status === 'started' || j.status === 'started') return;
        j.status = 'started';
        this.#changed();
        this.#on.start?.({ roster: message.roster, gameKeys: message.gameKeys, seat });
        return;
      }
    }
    this.#changed();
  }

  // ---- messages ----

  /** Takes in a message of the lobby. Returns whether it was one about open matches. */
  receive(from, content) {
    const message = parseMessage(content);
    if (!message) return false;
    if (from !== this.#me() && !this.#blocked().includes(from))
      this.#handle(from, message).catch((e) => console.warn('[open matches]', e));
    return true;
  }

  async #handle(from, message) {
    const { type, id } = message, h = this.#hosting, j = this.#joining;
    switch (type) {
      case 'match-list':
        return this.#list([from]);
      case 'match-open': {
        // One per player, under the key that Holochain says it came from.
        if (!this.#listed.has(from) && this.#listed.size >= MAX_LISTED) return;
        const { mode, version, nickname, taken, approve } = message;
        this.#listed.set(from, { id, host: from, nickname, mode, version, taken, approve, seenAt: this.#now() });
        return this.#changed();
      }
      case 'match-gone':
        if (this.#listed.get(from)?.id === id) this.#listed.delete(from);
        return this.#changed();
      case 'match-ask':
        if (h?.id === id) return this.#receiveAsk(h, from, message);
        return this.#send({ type: 'match-no', id, reason: 'gone' }, [from]);
      case 'match-here': {
        const guest = h?.id === id && h.guests.get(from);
        // They lost the seat without knowing it.
        if (!guest) return this.#send({ type: 'match-no', id, reason: 'gone' }, [from]);
        guest.seenAt = this.#now();
        if (h.start || !message.keys || guest.keys) return;
        const taken = [h.keys, ...[...h.guests.values()].map((g) => g.keys).filter(Boolean)];
        if (taken.some((k) => k.game === message.keys.game || k.records === message.keys.records)) return this.decline(from);
        guest.keys = message.keys;
        this.#changed();
        if (this.#isFull(h) && this.#canStart()) await this.start();
        return;
      }
      case 'match-leave':
        return h?.id === id ? this.#free(h, from) : undefined;
      case 'match-got-start':
        if (h?.id === id && h.start && h.guests.has(from)) h.guests.get(from).gotStart = true;
        return this.#changed();
    }
    if (j?.id === id && j.host === from && j.status !== 'over') return this.#receiveFromHost(j, from, message);
    // A host who keeps a seat for me that I no longer want. A refusal is never answered.
    if (type !== 'match-no') await this.#send({ type: 'match-leave', id }, [from]);
  }

  /** Repeats what may have got lost, and gives up on whoever went silent. */
  async tick() {
    const now = this.#now(), h = this.#hosting, j = this.#joining, work = [];
    for (const [host, m] of this.#listed) if (now - m.seenAt > LISTED_FOR_MS) this.#listed.delete(host);
    if (h?.start) {
      if (now - h.start.at < REPEAT_START_FOR_MS) work.push(this.#repeatStart(h));
    } else if (h) {
      for (const who of [h.guests, h.asking])
        for (const [agent, { seenAt }] of who) if (now - seenAt > SILENT_FOR_MS) work.push(this.#free(h, agent), this.#refuse(h, [agent], 'gone'));
      const names = [this.#nickname(), ...[...h.guests.values()].map((g) => g.nickname)];
      work.push(this.#send({ type: 'match-lobby', id: h.id, names }, [...h.guests.keys()]));
      if (now - this.#lastListed >= LIST_EVERY_MS) work.push(this.#list());
    }
    if (j && j.status !== 'over' && j.status !== 'started') {
      if (now - j.heardAt > (j.status === 'asking' ? ANSWER_WITHIN_MS : SILENT_FOR_MS)) this.#over('no-answer');
      else work.push(j.status === 'seated' ? this.#sayHere() : this.#ask());
    }
    this.#changed();
    await Promise.all(work).catch((e) => console.warn('[open matches]', e));
  }

  #audience() {
    return this.#lobby.audience().catch(() => []);
  }

  async #send(message, to) {
    if (to.length === 0) return;
    const content = JSON.stringify(message);
    if (new TextEncoder().encode(content).length > MAX_MESSAGE_BYTES) throw new Error('The invitation is too long for the lobby.');
    // A lost message is repeated, or its absence noticed.
    await this.#lobby.send(content, to).catch((e) => console.warn('[open matches] A message could not be sent', e));
  }

  #changed() {
    this.#on.change?.();
  }
}
