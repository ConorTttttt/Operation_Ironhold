// What players tell each other about open matches. The messages travel through Game Hub's
// public lobby as Holochain signals, so nothing here is stored in the network. They come
// from strangers: anything that is not a complete, well-formed message is dropped.

/** Players in a match, the host included. The names are those of the signed match records. */
export const MODES = {
  duel: { least: 2, most: 2 },
  gun_game: { least: 2, most: 2 },
  coop: { least: 2, most: 2 },
  teams: { least: 4, most: 4 },
  free_for_all: { least: 3, most: 4 },
};

/** The lobby drops anything longer. */
export const MAX_MESSAGE_BYTES = 4000;
const MAX_INVITE = 2500;

export const REFUSALS = ['gone', 'full', 'version', 'declined', 'failed'];

const ID = /^[0-9a-f]{32}$/;
const KEY = /^uhCAk[A-Za-z0-9_-]{48}$/;
const isText = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;
const isKey = (v) => typeof v === 'string' && KEY.test(v);

/** One line, without characters that reorder the text around them. */
export function cleanNickname(value) {
  if (typeof value !== 'string') return undefined;
  const line = value.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim();
  return [...line].slice(0, 40).join('') || undefined;
}

const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** `game` is the key that the MoQ connection proves, `records` the one that signs results. */
export const goodKeys = (k) => (isKey(k?.game) && isKey(k?.records) ? { game: k.game, records: k.records } : undefined);

/** The text that every player gets, byte for byte, and that the match-start record signs. */
export const rosterText = ({ id, mode, version, players }) =>
  JSON.stringify({ match_id: id, mode, game_version: version, players });

export function parseRoster(text) {
  const r = parseJson(text);
  if (!r || !ID.test(r.match_id) || !Object.hasOwn(MODES, r.mode) || !isText(r.game_version, 40)) return undefined;
  const { least, most } = MODES[r.mode], { players } = r;
  if (!Array.isArray(players) || players.length < least || players.length > most || !players.every(isKey)) return undefined;
  if (new Set(players).size !== players.length) return undefined;
  const { match_id: id, mode, game_version: version } = r;
  return rosterText({ id, mode, version, players }) === text ? { id, mode, version, players } : undefined;
}

const parsers = {
  // To everyone in the lobby.
  'match-list': () => ({}),
  'match-open'(m) {
    const nickname = cleanNickname(m.nickname), size = Object.hasOwn(MODES, m.mode) && MODES[m.mode];
    if (!size || !nickname || !isText(m.version, 40)) return undefined;
    if (!Number.isInteger(m.taken) || m.taken < 1 || m.taken > size.most) return undefined;
    return { mode: m.mode, version: m.version, nickname, taken: m.taken, approve: m.approve === true };
  },
  'match-gone': () => ({}),
  // From a player to the host.
  'match-ask'(m) {
    const nickname = cleanNickname(m.nickname);
    return nickname && isText(m.version, 40) ? { nickname, version: m.version } : undefined;
  },
  'match-here': (m) => ({ keys: goodKeys(m.keys) }),
  'match-leave': () => ({}),
  'match-got-start': () => ({}),
  // From the host to one player.
  'match-wait': () => ({}),
  'match-no': (m) => (REFUSALS.includes(m.reason) ? { reason: m.reason } : undefined),
  'match-seat': (m) => (isText(m.invite, MAX_INVITE) ? { invite: m.invite } : undefined),
  'match-lobby'(m) {
    if (!Array.isArray(m.names) || m.names.length > 4) return undefined;
    const names = m.names.map(cleanNickname);
    return names.every(Boolean) ? { names } : undefined;
  },
  'match-start'(m) {
    const roster = isText(m.roster, 1000) && parseRoster(m.roster);
    if (!roster || roster.id !== m.id || !Array.isArray(m.gameKeys) || !m.gameKeys.every(isKey)) return undefined;
    if (m.gameKeys.length !== roster.players.length || new Set(m.gameKeys).size !== m.gameKeys.length) return undefined;
    return { roster: m.roster, gameKeys: m.gameKeys };
  },
};

export function parseMessage(content) {
  if (typeof content !== 'string' || content.length > MAX_MESSAGE_BYTES) return undefined;
  const m = parseJson(content);
  if (!m || typeof m !== 'object' || !Object.hasOwn(parsers, m.type)) return undefined;
  if (m.type !== 'match-list' && !(typeof m.id === 'string' && ID.test(m.id))) return undefined;
  const fields = parsers[m.type](m);
  return fields && { type: m.type, id: m.id, ...fields };
}
