'use strict';
/*
 * The Café Dilemma: game server.
 * Keeps one "room" per workshop in memory and syncs the host screen with every player's phone
 * over WebSockets. Deploy on Render as a Web Service; run locally with `npm start`.
 *
 * Environment variables (all optional):
 *   PORT             port to listen on (Render sets this)
 *   HOST_PIN         if set, the host page must enter this PIN before it can create a room
 *   ALLOWED_ORIGINS  comma-separated list of sites allowed to connect, e.g. https://cafe-dilemma.netlify.app
 *   MAX_PLAYERS      players per room (default 80)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const game = require('./game');

const PORT = Number(process.env.PORT) || 3000;
const HOST_PIN = (process.env.HOST_PIN || '').trim();
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || 80;
const MAX_ROOMS = 100;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const WEB_DIR = path.join(__dirname, '..', 'web');
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';   // no I or O, they look like 1 and 0

const rooms = new Map();
const moved = new Map();   // old room code -> { next, at }: phones that come back to a finished room are sent on to the new one

/* ---------- game shape ---------- */
// After Start the game moves through these stages. The host can jump to any of them.
// r1 to r4 are the four decision rounds: each one is a week at the café.
const STAGES = ['roles', 'r1', 'r2', 'r3', 'r4', 'pitch', 'debrief'];
const ROUNDS = game.ROUNDS;
// Round 2 only deals the market cards: week 2 runs on the Round 1 decision.
const DECIDE = ['r1', 'r3', 'r4'];
const TIMER_SEC = { r1: 180, r2: 180, r3: 180, r4: 180, pitch: 60, debrief: 300 };
const CHOICES = ['A', 'B', 'C'];
const CARDS = ['low', 'mod', 'high'];
const SNAPSHOT_V = 2;

// The clock in the top bar. The pitch stage has no round clock, only the 60-second pitch timer.
function timerKey(stage) {
  if (stage === 'pitch') return null;
  return TIMER_SEC[stage] ? stage : null;
}
function freshTimers() {
  const t = {};
  Object.keys(TIMER_SEC).forEach((k) => { t[k] = { dur: TIMER_SEC[k] * 1000, left: TIMER_SEC[k] * 1000, endsAt: 0, running: false }; });
  return t;
}
function timerLeft(t) { return t.running ? Math.max(0, t.endsAt - Date.now()) : t.left; }
function timerView(t) {
  const left = timerLeft(t);
  return { dur: t.dur, left, endsAt: t.endsAt, running: t.running && left > 0 };
}
function timerStart(t) { let left = timerLeft(t); if (left <= 0) left = t.dur; t.left = left; t.endsAt = Date.now() + left; t.running = true; }
function timerPause(t) { t.left = timerLeft(t); t.running = false; }
function timerReset(t) { t.left = t.dur; t.running = false; t.endsAt = 0; }
function timerUntouched(t) { return !t.running && t.left === t.dur; }

function freshRound() { return { choice: null, by: null, votes: {} }; }
function ensureRound(room) {
  room.teams.forEach((t) => {
    if (!t.rounds) t.rounds = {};
    ROUNDS.forEach((k) => { if (!t.rounds[k]) t.rounds[k] = freshRound(); });
    if (t.card === undefined) t.card = null;
    if (t.real === undefined) t.real = null;
  });
}
function resetGame(room) {
  room.stage = 'roles';
  room.closed = { r1: false, r2: false, r3: false, r4: false };
  room.timers = freshTimers();
  room.deck = []; room.deckSize = 0; room.lastDraw = null;
  room.pitch = { lineup: [], idx: 0 };
  room.revealed = false;
}
function choicesOf(team) { return ROUNDS.map((k) => (DECIDE.includes(k) && team.rounds && team.rounds[k] ? team.rounds[k].choice : null)); }
// The options a team may pick in a round: the pilot is only a first step into MoMo (see game.allowed).
function optionsFor(team, k) { return game.allowed(ROUNDS.indexOf(k), game.effective(choicesOf(team))[0]); }
function resultOf(team) { return game.result(choicesOf(team), team.real); }
function teamOf(room, p) { return room.teams.find((t) => t.id === p.team) || null; }
function managerOf(team) { return team.members.find((m) => m.roles.includes('manager')) || null; }
function activeTeams(room) { return room.teams.filter((t) => t.members.length); }
// One card from the top of the shuffled deck, and the real demand behind it. A team that has a card never gets another.
function drawFor(room, team) {
  if (!team || team.card || !room.deck.length) return false;
  team.card = room.deck.shift();
  team.real = game.realFor(team.card);
  room.lastDraw = team.id;
  if (activeTeams(room).every((t) => t.card) && !room.closed.r2 && timerUntouched(room.timers.r2)) timerStart(room.timers.r2);
  return true;
}

/* ---------- helpers ---------- */
function send(ws, obj) {
  if (ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function fail(ws, code, message) {
  send(ws, { type: 'error', code, message });
}
function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)];
    if (!rooms.has(c)) return c;
  }
}
function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.normalize('NFC')
    .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, 24).join('').trim();
}
function cleanCode(raw) {
  return typeof raw === 'string' ? raw.trim().toUpperCase().slice(0, 8) : '';
}
// A player's reconnect token is derived from the room's host key, so it still works after the
// server restarts and the host restores the room.
function tokenFor(room, id) {
  return crypto.createHmac('sha256', room.hostKey).update(room.code + ':' + id).digest('hex').slice(0, 32);
}
function lanAddresses() {
  if (process.env.RENDER) return [];
  const out = [];
  const nets = os.networkInterfaces();
  Object.keys(nets).forEach((k) => (nets[k] || []).forEach((n) => {
    if (n.family === 'IPv4' && !n.internal) out.push(n.address);
  }));
  return out;
}

/* ---------- room model ---------- */
function makeRoom(code, hostKey) {
  const room = { code, hostKey, phase: 'lobby', players: new Map(), teams: [], teamTarget: null, hosts: new Set(), touched: Date.now() };
  resetGame(room);
  rooms.set(code, room);
  return room;
}
function makePlayer(id, name) {
  return { id, name, team: null, roles: [], late: false, sockets: new Set() };
}
function syncTeams(room) {
  room.players.forEach((p) => { p.team = null; p.roles = []; });
  room.teams.forEach((t) => t.members.forEach((m) => {
    const p = room.players.get(m.id);
    if (p) { p.team = t.id; p.roles = m.roles.slice(); }
  }));
}
function allTimers(room) {
  const out = {};
  Object.keys(TIMER_SEC).forEach((k) => { out[k] = timerView(room.timers[k]); });
  return out;
}
function hostView(room) {
  return {
    type: 'host:state', v: SNAPSHOT_V, room: room.code, phase: room.phase, stage: room.stage, closed: room.closed, now: Date.now(),
    teamTarget: room.teamTarget, maxPlayers: MAX_PLAYERS, timers: allTimers(room),
    deck: room.deck.slice(), deckSize: room.deckSize, lastDraw: room.lastDraw,
    pitch: { lineup: room.pitch.lineup.slice(), idx: room.pitch.idx }, revealed: room.revealed,
    players: Array.from(room.players.values()).map((p) => ({ id: p.id, name: p.name, connected: p.sockets.size > 0, team: p.team, roles: p.roles, late: p.late })),
    teams: room.teams.map((t) => {
      const rounds = {};
      ROUNDS.forEach((k) => { const r = (t.rounds && t.rounds[k]) || freshRound(); rounds[k] = { choice: r.choice, by: r.by, votes: Object.assign({}, r.votes) }; });
      return { id: t.id, members: t.members.map((m) => ({ id: m.id, roles: m.roles })), rounds, card: t.card || null,
        real: Number.isInteger(t.real) ? t.real : null, path: game.effective(choicesOf(t)), result: resultOf(t),
        opts: { r1: optionsFor(t, 'r1'), r3: optionsFor(t, 'r3'), r4: optionsFor(t, 'r4') } };
    }),
    lan: lanAddresses(), port: PORT,
  };
}
function playerView(room, p) {
  const team = teamOf(room, p);
  const key = timerKey(room.stage);
  const view = {
    type: 'state', room: room.code, phase: room.phase, stage: room.stage, closed: room.closed, now: Date.now(), count: room.players.size,
    timer: key ? timerView(room.timers[key]) : null,
    pitchTimer: room.stage === 'pitch' ? timerView(room.timers.pitch) : null,
    pitch: { lineup: room.pitch.lineup.slice(), idx: room.pitch.idx, current: room.pitch.lineup[room.pitch.idx] || null },
    revealed: room.revealed, deckLeft: room.deck.length,
    you: { id: p.id, name: p.name, team: p.team, roles: p.roles, late: p.late },
    team: null, rounds: null, path: null, card: null, pilot: null, weekly: null, real: null, result: null, isManager: false, managerName: '',
  };
  if (!team) return view;
  ensureRound(room);
  const nameOf = (id) => { const q = room.players.get(id); return q ? q.name : ''; };
  const mgr = managerOf(team);
  view.isManager = !!mgr && mgr.id === p.id;
  view.managerName = mgr ? nameOf(mgr.id) : '';
  view.team = {
    id: team.id,
    members: team.members.map((m) => {
      const q = room.players.get(m.id);
      return { name: q ? q.name : '', roles: m.roles, you: m.id === p.id, connected: q ? q.sockets.size > 0 : false };
    }),
  };
  view.rounds = {};
  ROUNDS.forEach((k) => {
    const r = team.rounds[k];
    view.rounds[k] = {
      choice: r.choice, mine: r.votes[p.id] || null, lockedBy: r.choice ? (r.by ? nameOf(r.by) : 'the host') : '',
      votes: team.members.filter((m) => r.votes[m.id]).map((m) => ({ name: nameOf(m.id), pick: r.votes[m.id], you: m.id === p.id })),
    };
  });
  view.path = game.effective(choicesOf(team));
  view.options = optionsFor(team, room.stage);
  view.card = team.card || null;
  // A pilot week tells the team its real demand in the following round.
  const at = STAGES.indexOf(room.stage), done = ROUNDS.filter((k) => STAGES.indexOf(k) < at);
  if (team.card && done.some((k, i) => view.path[i] === 'C')) view.pilot = { real: team.real };
  // Once a week is closed the team sees what that week earned. Week 1 needs no card: it is the same for every team.
  // Week 2 has no decision of its own: it runs on the Round 1 decision, and its result shows as soon as the team has its card.
  view.weekly = ROUNDS.map((k, i) => ((k === 'r2' ? !!team.card && room.closed.r1 : room.closed[k]) ? game.weekFor(i, view.path[i], team.real) : null));
  if (room.revealed && (room.stage === 'debrief')) { view.real = team.real; view.result = resultOf(team); }
  return view;
}
function broadcast(room) {
  room.touched = Date.now();
  const hv = hostView(room);
  room.hosts.forEach((ws) => send(ws, hv));
  room.players.forEach((p) => {
    if (!p.sockets.size) return;
    const pv = playerView(room, p);
    p.sockets.forEach((ws) => send(ws, pv));
  });
}
function dropPlayer(room, p, reason) {
  p.sockets.forEach((ws) => { send(ws, { type: 'removed', reason }); ws.player = null; ws.room = null; });
  p.sockets.clear();
  room.players.delete(p.id);
  if (room.phase !== 'lobby') {
    const team = game.removeFromTeams(room.teams, p.id);
    if (team && team.rounds) ROUNDS.forEach((k) => { if (team.rounds[k]) delete team.rounds[k].votes[p.id]; });
    syncTeams(room);
  }
}

/* ---------- restoring a room after a server restart ---------- */
function validSnapshot(s) {
  if (!s || typeof s !== 'object') return false;
  if (!/^[A-Z]{4}$/.test(s.room || '') || !/^[a-f0-9]{32,64}$/.test(s.hostKey || '')) return false;
  if (s.phase !== 'lobby' && s.phase !== 'started') return false;
  if (!Array.isArray(s.players) || s.players.length > MAX_PLAYERS) return false;
  if (!Array.isArray(s.teams) || s.teams.length > game.MAX_TEAMS) return false;
  const ids = new Set();
  for (const p of s.players) {
    if (!p || !/^[a-f0-9]{8}$/.test(p.id || '') || ids.has(p.id) || !cleanName(p.name)) return false;
    ids.add(p.id);
  }
  for (const t of s.teams) {
    if (!t || !Number.isInteger(t.id) || t.id < 1 || t.id > game.MAX_TEAMS || !Array.isArray(t.members)) return false;
    for (const m of t.members) {
      if (!m || !ids.has(m.id) || !Array.isArray(m.roles) || !m.roles.length || m.roles.length > 4) return false;
      if (!m.roles.every((r) => game.ROLES.includes(r))) return false;
    }
  }
  return true;
}
// Everything beyond players and teams is cleaned field by field, so an odd snapshot can never crash a room.
function restoreRoom(s) {
  const room = makeRoom(s.room, s.hostKey);
  const has = (id) => typeof id === 'string' && room.players.has(id);
  const choice = (c) => (CHOICES.includes(c) ? c : null);
  room.phase = s.phase;
  room.teamTarget = Number.isInteger(s.teamTarget) && s.teamTarget >= 1 && s.teamTarget <= game.MAX_TEAMS ? s.teamTarget : null;
  s.players.forEach((p) => {
    const q = makePlayer(p.id, cleanName(p.name));
    q.late = !!p.late && s.phase === 'started';
    room.players.set(q.id, q);
  });
  if (s.phase !== 'started') return room;
  // A game saved by an earlier version of the pages cannot be continued: the room comes back in the lobby with its players.
  if (s.v !== SNAPSHOT_V) { room.phase = 'lobby'; room.players.forEach((q) => { q.late = false; }); return room; }

  room.teams = s.teams.map((t) => {
    const rounds = {};
    ROUNDS.forEach((k) => {
      const r = t.rounds && t.rounds[k] && typeof t.rounds[k] === 'object' ? t.rounds[k] : {};
      const votes = {};
      if (r.votes && typeof r.votes === 'object') Object.keys(r.votes).forEach((id) => { if (has(id) && choice(r.votes[id])) votes[id] = r.votes[id]; });
      rounds[k] = { choice: choice(r.choice), by: has(r.by) ? r.by : null, votes };
    });
    const card = CARDS.includes(t.card) ? t.card : null;
    const range = card ? game.RANGE[card] : null;
    const real = range && Number.isInteger(t.real) && t.real >= range[0] && t.real <= range[1] ? t.real : (card ? game.realFor(card) : null);
    return { id: t.id, members: t.members.map((m) => ({ id: m.id, roles: m.roles.slice() })), rounds, card, real };
  });
  room.stage = STAGES.includes(s.stage) ? s.stage : 'roles';
  if (s.closed && typeof s.closed === 'object') ROUNDS.forEach((k) => { room.closed[k] = s.closed[k] === true; });
  if (Array.isArray(s.deck)) room.deck = s.deck.filter((c) => CARDS.includes(c)).slice(0, 10);
  room.deckSize = room.deck.length + room.teams.filter((t) => t.card).length;
  room.lastDraw = room.teams.some((t) => t.id === s.lastDraw && t.card) ? s.lastDraw : null;
  if (s.pitch && Array.isArray(s.pitch.lineup)) {
    const seen = new Set();
    room.pitch.lineup = s.pitch.lineup.filter((id) => room.teams.some((t) => t.id === id) && !seen.has(id) && seen.add(id)).slice(0, 4);
    room.pitch.idx = Number.isInteger(s.pitch.idx) ? Math.max(0, Math.min(Math.max(0, room.pitch.lineup.length - 1), s.pitch.idx)) : 0;
  }
  room.revealed = s.revealed === true;
  if (s.timers && typeof s.timers === 'object') {
    Object.keys(TIMER_SEC).forEach((k) => {
      const v = s.timers[k], t = room.timers[k];
      if (!v || typeof v !== 'object') return;
      const left = Number(v.left), endsAt = Number(v.endsAt);
      if (Number.isFinite(left)) t.left = Math.max(0, Math.min(t.dur, left));
      if (v.running === true && Number.isFinite(endsAt) && endsAt > Date.now() && endsAt - Date.now() <= t.dur) { t.endsAt = endsAt; t.running = true; }
    });
  }
  syncTeams(room);
  return room;
}

/* ---------- message handlers ---------- */
function pinOk(ws, pin) {
  if (!HOST_PIN) return true;
  ws.pinTries = (ws.pinTries || 0) + 1;
  if (ws.pinTries > 8) { fail(ws, 'too_many_tries', 'Too many wrong PINs. Reload the page and try again.'); return false; }
  if (typeof pin === 'string' && safeEqual(pin.trim(), HOST_PIN)) { ws.pinTries = 0; return true; }
  fail(ws, 'bad_pin', 'That host PIN is not correct.');
  return false;
}
function attachHost(ws, room) {
  if (ws.role === 'host' && ws.room && ws.room !== room) ws.room.hosts.delete(ws);   // switching rooms on one connection
  ws.role = 'host'; ws.room = room; room.hosts.add(ws);
  send(ws, { type: 'host:ready', room: room.code, hostKey: room.hostKey });
  broadcast(room);
}
function hostRoom(ws) {
  return ws.role === 'host' && ws.room && rooms.get(ws.room.code) === ws.room ? ws.room : null;
}
function startedRoom(ws) {
  const room = hostRoom(ws);
  return room && room.phase === 'started' ? room : null;
}
// The player's room, team and whether they hold the Business Manager seat. Null unless the game is running.
function seat(ws) {
  const room = ws.room, p = ws.player;
  if (!room || !p || ws.role !== 'player' || room.phase !== 'started') return null;
  const team = teamOf(room, p);
  if (!team) return null;
  ensureRound(room);
  const mgr = managerOf(team);
  return { room, p, team, isManager: !!mgr && mgr.id === p.id };
}

const handlers = {
  ping(ws) { send(ws, { type: 'pong' }); },

  /* ----- host: room and lobby ----- */
  'host:create'(ws, m) {
    if (!pinOk(ws, m.pin)) return;
    if (rooms.size >= MAX_ROOMS) return fail(ws, 'server_full', 'The server is hosting too many rooms right now. Try again later.');
    attachHost(ws, makeRoom(newCode(), crypto.randomBytes(24).toString('hex')));
  },
  'host:resume'(ws, m) {
    const room = rooms.get(cleanCode(m.room));
    if (!room || typeof m.hostKey !== 'string' || !safeEqual(m.hostKey, room.hostKey)) return fail(ws, 'room_not_found', 'That game room is no longer open.');
    attachHost(ws, room);
  },
  'host:restore'(ws, m) {
    const s = m.snapshot;
    if (!validSnapshot(s)) return fail(ws, 'bad_snapshot', 'The saved game could not be restored.');
    const existing = rooms.get(s.room);
    if (existing) {
      if (!safeEqual(s.hostKey, existing.hostKey)) return fail(ws, 'room_not_found', 'That game room is no longer open.');
      return attachHost(ws, existing);
    }
    if (!pinOk(ws, m.pin)) return;
    attachHost(ws, restoreRoom(s));
  },
  'host:config'(ws, m) {
    const room = hostRoom(ws); if (!room || room.phase !== 'lobby') return;
    room.teamTarget = Number.isInteger(m.teamTarget) && m.teamTarget >= 1 && m.teamTarget <= game.MAX_TEAMS ? m.teamTarget : null;
    broadcast(room);
  },
  'host:start'(ws) {
    const room = hostRoom(ws); if (!room || room.phase !== 'lobby') return;
    if (!room.players.size) return fail(ws, 'no_players', 'Nobody has joined yet.');
    room.teams = game.assignTeams(Array.from(room.players.keys()), room.teamTarget);
    room.phase = 'started';
    resetGame(room);
    room.deck = game.newDeck(); room.deckSize = room.deck.length;   // shuffled once, when the game starts
    ensureRound(room);
    syncTeams(room);
    broadcast(room);
  },
  'host:lobby'(ws) {
    const room = hostRoom(ws); if (!room) return;
    room.phase = 'lobby'; room.teams = [];
    resetGame(room);
    room.players.forEach((p) => { p.late = false; });
    syncTeams(room);
    broadcast(room);
  },
  'host:placeLate'(ws) {
    const room = startedRoom(ws); if (!room) return;
    room.players.forEach((p) => {
      if (p.late && game.addToSmallest(room.teams, p.id)) p.late = false;
    });
    ensureRound(room);
    syncTeams(room);
    broadcast(room);
  },
  'host:remove'(ws, m) {
    const room = hostRoom(ws); if (!room) return;
    const p = room.players.get(m.id); if (!p) return;
    dropPlayer(room, p, 'host');
    broadcast(room);
  },
  // A new game: a fresh room with the same content and rules. The old room closes and its phones are offered the new code.
  'host:next'(ws) {
    const room = hostRoom(ws); if (!room) return;
    if (rooms.size >= MAX_ROOMS + 1) return fail(ws, 'server_full', 'The server is hosting too many rooms right now. Try again later.');
    const nx = makeRoom(newCode(), crypto.randomBytes(24).toString('hex'));
    moved.set(room.code, { next: nx.code, at: Date.now() });
    room.players.forEach((p) => p.sockets.forEach((s) => { send(s, { type: 'closed', next: nx.code }); s.player = null; s.room = null; }));
    room.hosts.forEach((h) => { if (h !== ws) { send(h, { type: 'closed' }); h.role = null; h.room = null; } });
    rooms.delete(room.code);
    attachHost(ws, nx);
  },
  'host:close'(ws) {
    const room = hostRoom(ws); if (!room) return;
    room.players.forEach((p) => p.sockets.forEach((s) => { send(s, { type: 'closed' }); s.player = null; s.room = null; }));
    room.hosts.forEach((h) => { send(h, { type: 'closed' }); h.role = null; h.room = null; });
    rooms.delete(room.code);
  },

  /* ----- host: moving through the game ----- */
  'host:stage'(ws, m) {
    const room = startedRoom(ws); if (!room || !STAGES.includes(m.stage) || m.stage === room.stage) return;
    const fromKey = timerKey(room.stage), toKey = timerKey(m.stage);
    if (fromKey && fromKey !== toKey) timerPause(room.timers[fromKey]);
    if (room.stage === 'pitch') timerPause(room.timers.pitch);
    room.stage = m.stage;
    ensureRound(room);
    const at = STAGES.indexOf(m.stage);
    ROUNDS.forEach((k) => { if (at > STAGES.indexOf(k)) room.closed[k] = true; });   // a week that has passed cannot be changed
    // Rounds 3 and 4 open with news for every team, so their clocks start by themselves. Round 2 waits for the cards.
    if ((m.stage === 'r3' || m.stage === 'r4') && !room.closed[m.stage] && timerUntouched(room.timers[m.stage])) timerStart(room.timers[m.stage]);
    broadcast(room);
  },
  'host:round'(ws, m) {
    const room = startedRoom(ws); if (!room || !ROUNDS.includes(m.round)) return;
    room.closed[m.round] = m.closed === true;
    if (room.closed[m.round]) timerPause(room.timers[m.round]);
    broadcast(room);
  },
  'host:timer'(ws, m) {
    const room = startedRoom(ws); if (!room) return;
    const key = timerKey(room.stage); if (!key) return;
    const t = room.timers[key];
    if (m.action === 'start') timerStart(t); else if (m.action === 'pause') timerPause(t); else if (m.action === 'reset') timerReset(t); else return;
    broadcast(room);
  },
  // Record (or clear) a team's decision for a round, e.g. for an offline Business Manager.
  'host:decide'(ws, m) {
    const room = startedRoom(ws); if (!room || !DECIDE.includes(m.round)) return;
    const team = room.teams.find((t) => t.id === m.team); if (!team) return;
    if (m.choice !== null && !optionsFor(team, m.round).includes(m.choice)) return;
    ensureRound(room);
    team.rounds[m.round].choice = m.choice; team.rounds[m.round].by = null;
    broadcast(room);
  },
  'host:draw'(ws, m) {
    const room = startedRoom(ws); if (!room) return;
    if (room.stage !== 'r2') return fail(ws, 'wrong_stage', 'Cards are drawn in Round 2.');
    ensureRound(room);
    if (m.all === true) activeTeams(room).forEach((t) => drawFor(room, t));
    else {
      const team = room.teams.find((t) => t.id === m.team); if (!team) return;
      if (team.card) return fail(ws, 'has_card', 'Team ' + team.id + ' already has a card. Results are locked.');
      drawFor(room, team);
    }
    broadcast(room);
  },
  'host:pitch'(ws, m) {
    const room = startedRoom(ws); if (!room) return;
    const P = room.pitch, t = room.timers.pitch;
    if (m.action === 'lineup') {
      if (!Array.isArray(m.lineup)) return;
      const seen = new Set();
      const current = P.lineup[P.idx];
      P.lineup = m.lineup.filter((id) => room.teams.some((x) => x.id === id) && !seen.has(id) && seen.add(id)).slice(0, 4);
      const keep = P.lineup.indexOf(current);
      P.idx = keep >= 0 ? keep : Math.max(0, Math.min(P.idx, P.lineup.length - 1));
    } else if (m.action === 'start') timerStart(t);
    else if (m.action === 'pause') timerPause(t);
    else if (m.action === 'reset') timerReset(t);
    else if (m.action === 'next') { if (P.idx < P.lineup.length - 1) { P.idx++; timerReset(t); } }
    else if (m.action === 'prev') { if (P.idx > 0) { P.idx--; timerReset(t); } }
    else return;
    broadcast(room);
  },
  // Debrief: show (or hide again) each team's real demand and four-week result on every screen.
  'host:reveal'(ws, m) {
    const room = startedRoom(ws); if (!room || room.stage !== 'debrief') return;
    room.revealed = m.on !== false;
    broadcast(room);
  },

  /* ----- players ----- */
  join(ws, m) {
    if (ws.player) return;
    const room = rooms.get(cleanCode(m.room));
    if (!room) return fail(ws, 'room_not_found', 'No game with that code is open. Check the code on the big screen.');
    const name = cleanName(m.name);
    if (!name) return fail(ws, 'bad_name', 'Type your name first.');
    if (room.players.size >= MAX_PLAYERS) return fail(ws, 'room_full', 'This game is full.');
    const lower = name.toLocaleLowerCase();
    for (const p of room.players.values()) {
      if (p.name.toLocaleLowerCase() === lower) return fail(ws, 'name_taken', 'Someone is already using that name. Add your last initial.');
    }
    let id; do { id = crypto.randomBytes(4).toString('hex'); } while (room.players.has(id));
    const p = makePlayer(id, name);
    p.late = room.phase !== 'lobby';
    room.players.set(id, p);
    p.sockets.add(ws); ws.role = 'player'; ws.room = room; ws.player = p;
    send(ws, { type: 'joined', room: room.code, id, token: tokenFor(room, id), name });
    broadcast(room);
  },
  resume(ws, m) {
    const room = rooms.get(cleanCode(m.room));
    if (!room) {
      const mv = moved.get(cleanCode(m.room));
      if (mv && rooms.has(mv.next)) return send(ws, { type: 'closed', next: mv.next });
      return fail(ws, 'room_not_found', 'That game room is no longer open.');
    }
    const id = typeof m.id === 'string' ? m.id : '';
    if (typeof m.token !== 'string' || !/^[a-f0-9]{8}$/.test(id) || !safeEqual(m.token, tokenFor(room, id))) return fail(ws, 'not_in_room', 'Join the game again.');
    const p = room.players.get(id);
    if (!p) return fail(ws, 'not_in_room', 'You are no longer in this game. Join again.');
    if (ws.player && ws.player !== p) ws.player.sockets.delete(ws);
    p.sockets.add(ws); ws.role = 'player'; ws.room = room; ws.player = p;
    broadcast(room);
  },
  leave(ws) {
    const room = ws.room, p = ws.player;
    if (!room || !p || ws.role !== 'player') return;
    dropPlayer(room, p, 'left');
    broadcast(room);
  },

  // In each of the four rounds every member can recommend an option; only the Business Manager locks in the team decision.
  vote(ws, m) {
    const s = seat(ws); if (!s) return;
    const k = s.room.stage; if (!DECIDE.includes(k) || s.room.closed[k] || s.team.rounds[k].choice) return;
    if (k !== 'r1' && !s.team.card) return;
    const votes = s.team.rounds[k].votes;
    if (m.pick === null) delete votes[s.p.id]; else if (optionsFor(s.team, k).includes(m.pick)) votes[s.p.id] = m.pick; else return;
    broadcast(s.room);
  },
  lock(ws, m) {
    const s = seat(ws); if (!s) return;
    const k = s.room.stage;
    if (k === 'r2') return fail(ws, 'no_decision', 'Round 2 has no decision. Your Round 1 decision runs for week 2.');
    if (!DECIDE.includes(k) || s.room.closed[k]) return fail(ws, 'round_closed', 'This round is closed.');
    if (!s.isManager) return fail(ws, 'not_manager', 'Only the Business Manager can lock in the team decision.');
    if (k !== 'r1' && !s.team.card) return fail(ws, 'no_card', 'Wait for the host to draw your team\u2019s card.');
    const r = s.team.rounds[k];
    if (m.choice === null) { r.choice = null; r.by = null; }
    else if (optionsFor(s.team, k).includes(m.choice)) { r.choice = m.choice; r.by = s.p.id; r.votes[s.p.id] = m.choice; }
    else return;
    broadcast(s.room);
  },
};

/* ---------- HTTP: health check, plus the web pages when the folder sits next to the server ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const HAS_WEB = fs.existsSync(path.join(WEB_DIR, 'index.html'));

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size, pinRequired: !!HOST_PIN }));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (!HAS_WEB) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('The Café Dilemma game server is running.');
  }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (rel.endsWith('/')) rel += 'index.html';
  if (rel === '/host') rel = '/host.html';
  const file = path.normalize(path.join(WEB_DIR, rel));
  if (!file.startsWith(WEB_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});

/* ---------- WebSocket ---------- */
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 64 * 1024,
  verifyClient(info) {
    if (!ALLOWED.length) return true;
    return ALLOWED.includes((info.origin || '').replace(/\/+$/, ''));
  },
});

wss.on('connection', (ws) => {
  ws.isAlive = true; ws.role = null; ws.room = null; ws.player = null; ws.msgs = 0; ws.windowStart = Date.now();
  ws.on('pong', () => { ws.isAlive = true; });
  send(ws, { type: 'hello', pinRequired: !!HOST_PIN });
  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    const now = Date.now();
    if (now - ws.windowStart > 10000) { ws.windowStart = now; ws.msgs = 0; }
    if (++ws.msgs > 80) return;                       // ignore floods: 80 messages per 10 seconds is plenty
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (!m || typeof m.type !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, m.type)) return;
    try { handlers[m.type](ws, m); } catch (e) { console.error('handler failed:', m.type, e); fail(ws, 'server_error', 'Something went wrong on the server.'); }
  });
  ws.on('close', () => {
    const room = ws.room;
    if (!room) return;
    if (ws.role === 'host') room.hosts.delete(ws);
    if (ws.player) ws.player.sockets.delete(ws);
    if (rooms.get(room.code) === room) broadcast(room);
  });
  ws.on('error', () => {});
});

// Drop dead connections, and forget rooms nobody has touched for six hours.
const beat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    try { ws.ping(); } catch (e) { /* closing */ }
  });
  const now = Date.now();
  rooms.forEach((room, code) => {
    const live = room.hosts.size || Array.from(room.players.values()).some((p) => p.sockets.size);
    if (!live && now - room.touched > ROOM_TTL_MS) rooms.delete(code);
  });
  moved.forEach((mv, code) => {
    if (now - mv.at > ROOM_TTL_MS || !rooms.has(mv.next)) moved.delete(code);
  });
}, 30000);
wss.on('close', () => clearInterval(beat));

server.listen(PORT, () => {
  console.log('Café Dilemma server listening on port ' + PORT + (HOST_PIN ? ' (host PIN on)' : ' (no host PIN)'));
  if (HAS_WEB && !process.env.RENDER) {
    console.log('  Host screen:  http://localhost:' + PORT + '/host.html');
    lanAddresses().forEach((ip) => console.log('  Phones on the same Wi-Fi join at:  http://' + ip + ':' + PORT + '/'));
  }
});

module.exports = { server, wss, rooms };
