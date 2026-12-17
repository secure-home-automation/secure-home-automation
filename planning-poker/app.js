import {
  initializeApp, getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
  getFirestore, doc, collection, getDoc, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot,
  serverTimestamp, query, where, orderBy, increment,
} from './vendor/firebase.js';
import { firebaseConfig } from './firebase-config.js';

// ---------- Constants ----------
const DECK = [
  { v: '1' }, { v: '2' }, { v: '3' }, { v: '5' }, { v: '8' }, { v: '13' },
  { v: '?', label: '?', hint: 'Not sure', cls: 'unsure' },
  { v: 'coffee', label: '☕', hint: 'Break', cls: 'coffee' },
];
const NUMERIC = DECK.filter(c => /^\d+$/.test(c.v)).map(c => Number(c.v));
const ACTIVE_MS = 3 * 60 * 60 * 1000; // show people seen in the last 3 hours
const HEARTBEAT_MS = 60 * 1000;

const roomId = (new URLSearchParams(location.search).get('room') || 'team')
  .toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) || 'team';

// ---------- DOM helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const label = v => v === 'coffee' ? '☕' : v;
function show(viewId) {
  for (const v of ['loadingView', 'signInView', 'deniedView', 'setupView', 'roomView']) $(v).classList.toggle('hidden', v !== viewId);
}
let snackTimer;
function snack(msg) {
  const el = $('snackbar'); el.textContent = msg; el.classList.add('show');
  clearTimeout(snackTimer); snackTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
function initials(name) { return (name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(); }
function avatarHtml(p) {
  return p.photo
    ? `<img class="avatar" src="${esc(p.photo)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="avatar" style="display:inline-flex;align-items:center;justify-content:center;font-size:11px;color:#174ea6">${esc(initials(p.name))}</span>`;
}

// ---------- Setup check ----------
if (!firebaseConfig.apiKey || firebaseConfig.apiKey.startsWith('PASTE')) {
  show('setupView');
  throw new Error('Firebase config missing: edit planning-poker/firebase-config.js');
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

// ---------- State ----------
const state = {
  user: null, room: null, participants: [], myVote: null, votes: [], history: [],
  unsubs: [], votesUnsub: null, myVoteUnsub: null, heartbeat: null, votesRound: null,
};
const roomRef = () => doc(db, 'rooms', roomId);
const partRef = uid => doc(db, 'rooms', roomId, 'participants', uid);
const voteRef = uid => doc(db, 'rooms', roomId, 'votes', uid);

// ---------- Auth ----------
$('signInBtn').onclick = async () => {
  $('signInError').classList.add('hidden');
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
    $('signInError').textContent = `Sign-in failed: ${e.code || e.message}`;
    $('signInError').classList.remove('hidden');
  }
};
const doSignOut = async () => { await leave(); await signOut(auth); };
$('signOutBtn').onclick = doSignOut;
$('deniedSignOut').onclick = doSignOut;

onAuthStateChanged(auth, async user => {
  state.user = user;
  $('userbox').classList.toggle('hidden', !user);
  if (!user) { cleanup(); show('signInView'); return; }
  $('userPhoto').src = user.photoURL || '';
  $('userPhoto').classList.toggle('hidden', !user.photoURL);
  $('userPhoto').title = `${user.displayName || ''} <${user.email}>`;
  $('roomName').textContent = roomId;
  show('loadingView');
  try {
    // Reading the room is the access check: the security rules only allow team emails.
    const snap = await getDoc(roomRef());
    if (!snap.exists()) await setDoc(roomRef(), { story: '', revealed: false, round: 1, updatedAt: serverTimestamp() });
    await claimFacilitator();
    await join();
    show('roomView');
  } catch (e) {
    console.error(e);
    if (e.code === 'permission-denied') {
      $('deniedEmail').textContent = user.email; $('userbox').classList.add('hidden'); show('deniedView');
    } else { snack(`Could not open the room: ${e.code || e.message}`); show('signInView'); }
  }
});

// ---------- Facilitator ----------
// Only the Scrum Master's email (set in the Firestore rules) may change the room:
// start rounds, reveal, re-vote and save estimates. Everyone tries to claim the
// facilitator role on sign-in; the rules reject it for everyone else.
async function claimFacilitator() {
  const u = state.user;
  try {
    await updateDoc(roomRef(), { facilitatorUid: u.uid, facilitatorName: u.displayName || u.email.split('@')[0] });
  } catch (e) { if (e.code !== 'permission-denied') console.warn(e); }
}
const isFacilitator = () => !!state.room && state.room.facilitatorUid === state.user?.uid;

// ---------- Room ----------
async function join() {
  cleanup();
  const u = state.user;
  await setDoc(partRef(u.uid), {
    name: u.displayName || u.email.split('@')[0], photo: u.photoURL || '', lastSeen: Date.now(),
  }, { merge: true });
  state.heartbeat = setInterval(() => setDoc(partRef(u.uid), { lastSeen: Date.now() }, { merge: true }).catch(() => {}), HEARTBEAT_MS);

  state.unsubs.push(onSnapshot(roomRef(), s => { state.room = s.data() || null; onRoomChange(); }, err));
  state.unsubs.push(onSnapshot(collection(db, 'rooms', roomId, 'participants'), s => {
    state.participants = s.docs.map(d => ({ uid: d.id, ...d.data() }));
    render();
  }, err));
  state.unsubs.push(onSnapshot(query(collection(db, 'rooms', roomId, 'history'), orderBy('at', 'desc')), s => {
    state.history = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderHistory();
  }, err));
  state.myVoteUnsub = onSnapshot(voteRef(u.uid), s => { state.myVote = s.exists() ? s.data() : null; render(); }, err);
}
function err(e) { console.error(e); snack(e.code === 'permission-denied' ? 'Permission denied' : `Sync error: ${e.code || e.message}`); }

async function leave() {
  if (state.user) await setDoc(partRef(state.user.uid), { lastSeen: 0 }, { merge: true }).catch(() => {});
  cleanup();
}
function cleanup() {
  state.unsubs.forEach(f => f()); state.unsubs = [];
  if (state.myVoteUnsub) state.myVoteUnsub(); state.myVoteUnsub = null;
  stopVotes();
  clearInterval(state.heartbeat);
}
function stopVotes() { if (state.votesUnsub) state.votesUnsub(); state.votesUnsub = null; state.votes = []; state.votesRound = null; }

function onRoomChange() {
  const r = state.room;
  // Only after the reveal are we allowed (by the rules) to read everyone's votes.
  if (r && r.revealed) {
    if (state.votesRound !== r.round) {
      stopVotes();
      state.votesRound = r.round;
      state.votesUnsub = onSnapshot(
        query(collection(db, 'rooms', roomId, 'votes'), where('round', '==', r.round)),
        s => { state.votes = s.docs.map(d => ({ uid: d.id, ...d.data() })); render(); },
        e => { if (e.code !== 'permission-denied') err(e); },
      );
    }
  } else stopVotes();
  render();
}

// ---------- Actions ----------
async function vote(v) {
  const r = state.room; if (!r || r.revealed) return;
  const u = state.user;
  const current = state.myVote && state.myVote.round === r.round ? state.myVote.value : null;
  try {
    if (current === v) {
      await deleteDoc(voteRef(u.uid));
      await setDoc(partRef(u.uid), { votedRound: 0, lastSeen: Date.now() }, { merge: true });
    } else {
      await setDoc(voteRef(u.uid), { value: v, round: r.round, name: u.displayName || u.email, at: serverTimestamp() });
      await setDoc(partRef(u.uid), { votedRound: r.round, lastSeen: Date.now() }, { merge: true });
    }
  } catch (e) { err(e); }
}
$('revealBtn').onclick = () => updateDoc(roomRef(), { revealed: true, updatedAt: serverTimestamp() }).catch(err);
$('revoteBtn').onclick = () => updateDoc(roomRef(), { revealed: false, round: increment(1), updatedAt: serverTimestamp() }).catch(err);
$('newRoundBtn').onclick = startRound;
$('storyInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); startRound(); } });
$('storyInput').addEventListener('input', e => { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 2 + 'px'; });
async function startRound() {
  const story = $('storyInput').value.trim();
  if (!story) { $('storyInput').focus(); snack('Type the story first, e.g. SCRUM-12 Login with OTP'); return; }
  try {
    await updateDoc(roomRef(), { story, revealed: false, round: increment(1), updatedAt: serverTimestamp() });
    $('storyInput').value = ''; $('storyInput').style.height = '';
  } catch (e) { err(e); }
}
$('finalSelect').onchange = () => { state.pickedRound = state.room?.round; };
$('saveBtn').onclick = async () => {
  const r = state.room; const est = $('finalSelect').value;
  if (!r || !r.revealed || !est) return;
  const s = stats(state.votes);
  try {
    await addDoc(collection(db, 'rooms', roomId, 'history'), {
      story: r.story || '(untitled)', estimate: est, average: s.avg, round: r.round,
      votes: Object.fromEntries(state.votes.map(v => [v.name || v.uid, v.value])),
      by: state.user.displayName || state.user.email, at: Date.now(),
    });
    snack(`Saved ${est} points for "${r.story || 'story'}"`);
  } catch (e) { err(e); }
};
$('exportBtn').onclick = () => {
  if (!state.history.length) { snack('Nothing to download yet: reveal a round and press Save to history first'); return; }
  const rows = [['Story', 'Estimate', 'Average', 'Votes', 'Saved by', 'Saved at']];
  for (const h of [...state.history].reverse()) {
    rows.push([h.story, h.estimate, h.average ?? '', Object.entries(h.votes || {}).map(([n, v]) => `${n}: ${label(v)}`).join('; '),
      h.by, new Date(h.at).toLocaleString()]);
  }
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
  a.download = `planning-poker-${roomId}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.style.display = 'none'; document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 1000);
  snack(`Downloaded ${state.history.length} estimate${state.history.length > 1 ? 's' : ''} as CSV`);
};

// ---------- Stats ----------
function stats(votes) {
  const nums = votes.filter(v => /^\d+$/.test(v.value)).map(v => Number(v.value));
  const coffee = votes.filter(v => v.value === 'coffee').length;
  const unsure = votes.filter(v => v.value === '?').length;
  if (!nums.length) return { avg: null, nums, coffee, unsure };
  const avg = Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
  const nearest = NUMERIC.reduce((best, c) => Math.abs(c - avg) < Math.abs(best - avg) || (Math.abs(c - avg) === Math.abs(best - avg) && c > best) ? c : best, NUMERIC[0]);
  const min = Math.min(...nums), max = Math.max(...nums);
  const consensus = min === max && unsure === 0;
  const gap = NUMERIC.indexOf(max) - NUMERIC.indexOf(min);
  return { avg, nearest, min, max, consensus, gap, nums, coffee, unsure };
}

// ---------- Render ----------
function activePlayers() {
  const now = Date.now();
  return state.participants
    .filter(p => p.uid === state.user?.uid || (p.lastSeen && now - p.lastSeen < ACTIVE_MS))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

function render() {
  const r = state.room; if (!r || !state.user) return;
  const revealed = !!r.revealed;
  const players = activePlayers();
  const votedCount = players.filter(p => p.votedRound === r.round).length;
  const voteByUid = Object.fromEntries(state.votes.map(v => [v.uid, v.value]));
  const myValue = state.myVote && state.myVote.round === r.round ? state.myVote.value : null;
  const s = revealed ? stats(state.votes) : null;

  $('storyText').textContent = r.story || (isFacilitator() ? 'No story yet: type one below and start a round' : 'Waiting for the Scrum Master to start a round');
  $('storyText').classList.toggle('empty', !r.story);
  $('roundNo').textContent = r.round;
  $('roundStatus').textContent = revealed ? 'Cards revealed' : 'Voting';
  $('votedCount').textContent = `${votedCount}/${players.length} voted`;
  const fac = isFacilitator();
  $('facilitatorName').textContent = r.facilitatorName ? r.facilitatorName + (fac ? ' (you)' : '') : 'not set';
  $('revealBtn').classList.toggle('hidden', revealed || !fac);
  $('revealBtn').disabled = votedCount === 0;
  $('revoteBtn').classList.toggle('hidden', !revealed || !fac);
  $('storyForm').classList.toggle('hidden', !fac);
  $('saveRow').classList.toggle('hidden', !fac);
  $('waitNote').classList.toggle('hidden', fac);
  $('waitNote').textContent = `Waiting for ${r.facilitatorName || 'the Scrum Master'} to ${revealed ? 'start the next round' : 'reveal'}`;
  $('deckHint').textContent = revealed ? 'Cards are revealed. Press Re-vote or start the next story.' : (myValue ? `You picked ${label(myValue)}. Click it again to take it back.` : 'Pick your card: nobody sees it until the reveal');

  // Table
  $('players').innerHTML = players.map(p => {
    const voted = p.votedRound === r.round;
    const val = revealed ? voteByUid[p.uid] : (p.uid === state.user.uid ? myValue : null);
    let frontCls = 'none', frontTxt = 'no vote';
    if (val) {
      frontTxt = label(val);
      frontCls = val === 'coffee' ? 'coffee' : val === '?' ? 'unsure' : '';
      if (revealed && s && s.nums.length > 1 && s.min !== s.max && /^\d+$/.test(val)) {
        if (Number(val) === s.min) frontCls += ' low';
        if (Number(val) === s.max) frontCls += ' high';
      }
    }
    const status = revealed ? '' : voted
      ? '<span class="status ok"><span class="material-symbols-rounded">check_circle</span>Voted</span>'
      : '<span class="status"><span class="material-symbols-rounded">hourglass_top</span>Thinking…</span>';
    return `<div class="player">
      <div class="slot ${voted ? 'voted' : ''} ${revealed ? 'revealed' : ''}">
        <div class="flip"><div class="face back">${voted ? '' : '<span class="material-symbols-rounded">style</span>'}</div>
        <div class="face front ${frontCls}">${esc(frontTxt)}</div></div>
      </div>
      <div class="row" style="gap:6px;justify-content:center">${avatarHtml(p)}<span class="name ${p.uid === state.user.uid ? 'me' : ''}">${esc(p.name)}</span></div>
      ${status}
    </div>`;
  }).join('');

  // Deck
  $('deck').innerHTML = DECK.map(c => `<button class="pcard ${c.cls || ''} ${myValue === c.v ? 'selected' : ''}" data-v="${esc(c.v)}" ${revealed ? 'disabled' : ''} title="${esc(c.hint || c.v + ' points')}">
    ${esc(c.label || c.v)}${c.hint ? `<small>${esc(c.hint)}</small>` : ''}</button>`).join('');
  $('deck').querySelectorAll('.pcard').forEach(b => b.onclick = () => vote(b.dataset.v));

  // Results
  $('results').classList.toggle('hidden', !revealed);
  if (revealed && s) renderResults(s, players);
}

function renderResults(s, players) {
  const votes = state.votes;
  $('statAvg').textContent = s.avg ?? '–';
  $('statSuggest').textContent = s.nearest ?? '–';
  $('statSpread').textContent = s.nums.length ? (s.min === s.max ? s.min : `${s.min}–${s.max}`) : '–';
  $('statConsensus').innerHTML = !s.nums.length ? '–' : s.consensus
    ? '<span class="material-symbols-rounded" style="font-size:32px;color:var(--green)">verified</span>'
    : (s.gap <= 1 ? 'Close' : 'Split');
  $('coffeeBanner').classList.toggle('hidden', !(votes.length && s.coffee * 2 >= votes.length));

  const nameOf = uid => (players.find(p => p.uid === uid) || votes.find(v => v.uid === uid) || {}).name || 'Someone';
  let msg = '';
  if (s.nums.length > 1 && !s.consensus && s.gap > 1) {
    const lows = votes.filter(v => v.value === String(s.min)).map(v => nameOf(v.uid));
    const highs = votes.filter(v => v.value === String(s.max)).map(v => nameOf(v.uid));
    msg = `Big spread. <b>${esc(lows.join(', '))}</b> (${s.min}) and <b>${esc(highs.join(', '))}</b> (${s.max}) explain their thinking, then re-vote.`;
  } else if (s.consensus) msg = `Everyone agrees on <b>${s.min}</b>. Save it and move on.`;
  if (s.unsure) msg += `${msg ? ' ' : ''}${s.unsure} person${s.unsure > 1 ? 's' : ''} picked <b>?</b>: clarify the story before re-voting.`;
  $('discuss').innerHTML = msg; $('discuss').classList.toggle('hidden', !msg);

  const groups = {};
  for (const v of votes) (groups[v.value] ||= []).push(nameOf(v.uid));
  const order = DECK.map(c => c.v).filter(v => groups[v]);
  const maxN = Math.max(1, ...order.map(v => groups[v].length));
  $('bars').innerHTML = order.map(v => `<div class="bar"><span class="v">${esc(label(v))}</span>
    <div class="track"><div class="fill" style="width:${(groups[v].length / maxN) * 100}%"></div></div>
    <span class="who" title="${esc(groups[v].join(', '))}">${groups[v].length} · ${esc(groups[v].join(', '))}</span></div>`).join('');

  // Default the final estimate to the nearest card, unless someone picked one this round.
  const sel = $('finalSelect');
  if (!sel.options.length) sel.innerHTML = NUMERIC.map(n => `<option value="${n}">${n}</option>`).join('');
  if (state.pickedRound !== state.room.round) sel.value = String(s.nearest ?? NUMERIC[0]);
}

function renderHistory() {
  const list = $('historyList');
  if (!state.history.length) { list.innerHTML = '<div class="muted tiny">Saved estimates appear here.</div>'; return; }
  list.innerHTML = state.history.map(h => `<div class="hist" title="${esc(Object.entries(h.votes || {}).map(([n, v]) => `${n}: ${label(v)}`).join(', '))}">
    <span class="s">${esc(h.story)}</span><span class="e">${esc(h.estimate)}</span></div>`).join('');
}

window.addEventListener('beforeunload', () => { if (state.user) setDoc(partRef(state.user.uid), { lastSeen: 0 }, { merge: true }); });
