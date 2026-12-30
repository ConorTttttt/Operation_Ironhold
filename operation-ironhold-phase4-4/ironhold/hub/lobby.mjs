// How two party members agree to play. Each writes notes to the game's own Holochain
// network: a challenge to someone, or the acceptance of one, with the signed offer that
// the hub needs to connect them. Nothing here runs while a match is played.

export const NOTE_TITLE = 'ironhold/1';
/** The hub's offers last ten minutes; stop a little earlier, as clocks differ. */
export const CHALLENGE_MS = 9 * 60_000;
const MATCH = /^ih-[a-f0-9]{16}$/;

export const newMatch = () =>
  'ih-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

export const writeNote = ({ kind, match, to, offer }) => ({
  title: NOTE_TITLE,
  content: JSON.stringify({ kind, match, to, offer }),
});

/** The note in a post, or undefined. `author` and `at` (ms) come from its signed action. */
export function readNote({ title, content }, author, at) {
  if (title !== NOTE_TITLE) return undefined;
  try {
    const { kind, match, to, offer } = JSON.parse(content);
    const fits = ['challenge', 'accept'].includes(kind) && MATCH.test(match);
    return fits && typeof to === 'string' && typeof offer === 'string' ? { kind, match, to, offer, author, at } : undefined;
  } catch {
    return undefined;
  }
}

/** Who wants to play against me now: only the last thing that each player wrote counts. */
export function challengesFor(notes, me, now) {
  const last = new Map();
  for (const n of notes) if (!last.has(n.author) || n.at > last.get(n.author).at) last.set(n.author, n);
  return [...last.values()].filter(
    (n) =>
      n.kind === 'challenge' && n.to === me && n.author !== me && now - n.at < CHALLENGE_MS &&
      !notes.some((mine) => mine.author === me && mine.kind === 'accept' && mine.match === n.match),
  );
}

export const acceptanceOf = (notes, { match, me, them }) =>
  notes.find((n) => n.kind === 'accept' && n.match === match && n.author === them && n.to === me);

/** Both players work this out alike, from the keys that the hub has verified. */
export const roleOf = (me, them) => (me < them ? 'host' : 'client');

export const gameUrl = ({ role, match }) =>
  'game.html?' + new URLSearchParams({ localmp: role, mode: 'pvp', transport: 'hub', room: match });
