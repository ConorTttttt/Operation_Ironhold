// The first screen in Game Hub: pick someone from the party, then play them.
import { AppletServices, WeaveClient } from '@theweave/api';
import { decodeHashFromBase64, encodeHashToBase64 } from '@holochain/client';
import { decode } from '@msgpack/msgpack';
import { acceptanceOf, challengesFor, gameUrl, newMatch, readNote, roleOf, writeNote } from './lobby.mjs';

const POLL_MS = 1000;
const $ = (id) => document.getElementById(id);
const say = (text) => ($('message').textContent = text);

const services = new AppletServices();
services.getAssetInfo = async () => ({ name: 'Operation Ironhold', icon_src: '' });
let weave, me, online = {}, notes = [], names = new Map();
let session, waiting, busy = false, frame;

const zome = (fn_name, payload) =>
  weave.renderInfo.appletClient.callZome({ role_name: 'forum', zome_name: 'posts', fn_name, payload });

async function readNotes() {
  const records = await zome('get_all_posts', null);
  return records.flatMap((r) => {
    const { author, timestamp } = r.signed_action.hashed.content.header;
    const post = r.entry.Present && decode(r.entry.Present.entry);
    return (post && readNote(post, encodeHashToBase64(author), timestamp / 1000)) || [];
  });
}

/** The nickname in the party, asked for once a player is first seen. */
function nameOf(agent) {
  if (!names.has(agent)) {
    names.set(agent, undefined);
    weave.renderInfo.profilesClient
      .getAgentProfile(decodeHashFromBase64(agent))
      .then((p) => (p ? names.set(agent, p.entry.nickname) : names.delete(agent)), () => names.delete(agent))
      .then(render);
  }
  return names.get(agent) || 'A party member';
}

function row(agent, text, label, action, challenge) {
  const li = document.createElement('li'), span = document.createElement('span'), button = document.createElement('button');
  li.classList.toggle('challenge', challenge);
  span.textContent = text;
  button.type = 'button';
  button.textContent = label;
  button.disabled = busy;
  button.addEventListener('click', () => run(action));
  li.append(span, button);
  return li;
}

let drawn = '';
function render() {
  const challenges = challengesFor(notes, me, Date.now());
  const others = Object.keys(online).filter((a) => a !== me && online[a].status !== 'offline' && !challenges.some((c) => c.author === a));
  // Redraw only on a change, or a button could be replaced under the pointer.
  const state = JSON.stringify([challenges.map((c) => c.match), others, busy, waiting?.match, [...challenges.map((c) => c.author), ...others].map(nameOf)]);
  if (state === drawn) return;
  drawn = state;
  $('players').replaceChildren(
    ...challenges.map((c) => row(c.author, `${nameOf(c.author)} wants to play`, 'JOIN', () => accept(c), true)),
    ...others.map((a) => waiting?.them === a
      ? row(a, `Waiting for ${nameOf(a)}…`, 'CANCEL', cancel, false)
      : row(a, nameOf(a), 'CHALLENGE', () => challenge(a), false)),
  );
  if (!busy) say(waiting ? 'They need this game open to answer. Just after installing, it can take a few minutes to reach them.' : challenges.length || others.length ? 'Who do you want to play?' : 'Nobody else in this party is online.');
}

/** Runs one action at a time and shows why it failed. */
async function run(action) {
  if (busy) return;
  busy = true;
  render();
  let problem;
  try { await action(); } catch (e) { problem = e; await cancel(); }
  busy = false;
  if (!frame) render();
  if (problem) say(`That did not work: ${problem.message || problem}`);
}

async function cancel() {
  const old = session;
  session = waiting = undefined;
  await old?.close().catch(() => {});
}

async function open(match) {
  if (!weave.realtime) throw new Error('this version of Game Hub cannot connect players');
  await cancel();
  session = await weave.realtime.open({ match });
}

async function challenge(them) {
  say('Sending the challenge…');
  const match = newMatch();
  await open(match);
  await zome('create_post', writeNote({ kind: 'challenge', match, to: them, offer: session.offer }));
  waiting = { match, me, them };
}

async function accept({ match, author, offer }) {
  say('Joining…');
  await open(match);
  const note = writeNote({ kind: 'accept', match, to: author, offer: session.offer });
  await zome('create_post', note);
  await play(match, author, offer);
}

async function play(match, them, offer) {
  const { agent } = await session.connect(offer);
  if (agent !== them) throw new Error('someone else answered');
  const port = session.takePort();
  window.ironholdHubPort = () => port;
  waiting = undefined;
  frame = document.createElement('iframe');
  frame.title = 'Operation Ironhold';
  frame.allow = 'fullscreen; autoplay';
  frame.src = gameUrl({ role: roleOf(me, them), match });
  frame.addEventListener('load', () => frame?.focus());
  $('lobby').hidden = true;
  $('leave').hidden = false;
  document.body.prepend(frame);
}

$('leave').addEventListener('click', () => run(async () => {
  frame?.remove();
  frame = undefined;
  $('lobby').hidden = false;
  $('leave').hidden = true;
  await cancel();
}));

async function poll() {
  try {
    if (!frame) {
      notes = await readNotes();
      const answer = waiting && !busy && acceptanceOf(notes, waiting);
      if (answer) await run(() => { say('Connecting…'); return play(answer.match, answer.author, answer.offer); });
      else render();
    }
  } catch (e) {
    console.error('[Ironhold] Could not read the challenges:', e);
  }
  setTimeout(poll, POLL_MS);
}

try {
  weave = await WeaveClient.connect(services);
  if (weave.renderInfo.type !== 'applet-view' || weave.renderInfo.view.type !== 'main') throw new Error('Open the game itself to play');
  me = encodeHashToBase64(weave.renderInfo.appletClient.myPubKey);
  weave.renderInfo.peerStatusStore.subscribe((value) => { online = value || {}; });
  void poll();
} catch (e) {
  say(String(e.message || e));
}
