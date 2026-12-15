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
const STAGES = ['roles', 'r1', 'r2', 'r3', 'r4', 'sim', 'talk'];
const TIMER_SEC = { r1: 240, r2: 240, r3: 240, r4: 300, pitch: 60, debrief: 300 };
const CHOICES = ['A', 'B', 'C'];
const CARDS = ['low', 'mod', 'high'];
// Round 3 sheet: which role writes which answer.
const FIELDS = { reason: 'manager', risk: 'manager', impact: 'finance', benefit: 'marketing', metric: 'operations' };
const FIELD_MAX = 120;

function timerKey(stage) {
  if (stage === 'sim' || stage === 'talk') return 'debrief';
  return stage !== 'pitch' && TIMER_SEC[stage] ? stage : null;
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

function freshR1() { return { choice: null, by: null, votes: {} }; }
function freshR3() { return { choice: null, by: null, fields: {} }; }
function ensureRound(room) {
  room.teams.forEach((t) => {
    if (!t.r1) t.r1 = freshR1();
    if (!t.r3) t.r3 = freshR3();
    if (t.card === undefined) t.card = null;
  });
}
function resetGame(room) {
  room.stage = 'roles';
  room.closed = { r1: false, r3: false };
  room.timers = freshTimers();
  room.deck = []; room.deckSize = 0; room.lastDraw = null;
  room.pitch = { lineup: [], idx: 0 };
  room.simX = 0;
}
function teamOf(room, p) { return room.teams.find((t) => t.id === p.team) || null; }
function managerOf(team) { return team.members.find((m) => m.roles.includes('manager')) || null; }
function activeTeams(room) { return room.teams.filter((t) => t.members.length); }
function cleanText(raw) {
  if (typeof raw !== 'string') return '';
  return Array.from(raw.normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')).slice(0, FIELD_MAX).join('');
}
// One card from the top of the shuffled deck. A team that has a card never gets another.
function drawFor(room, team) {
  if (!team || team.card || !room.deck.length) return false;
  team.card = room.deck.shift();
  room.lastDraw = team.id;
  if (activeTeams(room).every((t) => t.card) && timerUntouched(room.timers.r2)) timerStart(room.timers.r2);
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
    type: 'host:state', room: room.code, phase: room.phase, stage: room.stage, closed: room.closed, now: Date.now(),
    teamTarget: room.teamTarget, maxPlayers: MAX_PLAYERS, timers: allTimers(room),
    deck: room.deck.slice(), deckSize: room.deckSize, lastDraw: room.lastDraw,
    pitch: { lineup: room.pitch.lineup.slice(), idx: room.pitch.idx }, simX: room.simX,
    players: Array.from(room.players.values()).map((p) => ({ id: p.id, name: p.name, connected: p.sockets.size > 0, team: p.team, roles: p.roles, late: p.late })),
    teams: room.teams.map((t) => ({
      id: t.id, members: t.members.map((m) => ({ id: m.id, roles: m.roles })),
      r1: t.r1 ? { choice: t.r1.choice, by: t.r1.by, votes: Object.assign({}, t.r1.votes) } : freshR1(),
      card: t.card || null,
      r3: t.r3 ? { choice: t.r3.choice, by: t.r3.by, fields: Object.assign({}, t.r3.fields) } : freshR3(),
    })),
    lan: lanAddresses(), port: PORT,
  };
}
function playerView(room, p) {
  const team = teamOf(room, p);
  const key = timerKey(room.stage);
  const view = {
    type: 'state', room: room.code, phase: room.phase, stage: room.stage, closed: room.closed, now: Date.now(), count: room.players.size,
    timer: key ? timerView(room.timers[key]) : null,
    pitchTimer: room.stage === 'r4' ? timerView(room.timers.pitch) : null,
    pitch: { lineup: room.pitch.lineup.slice(), idx: room.pitch.idx, current: room.pitch.lineup[room.pitch.idx] || null },
    simX: room.simX, deckLeft: room.deck.length,
    you: { id: p.id, name: p.name, team: p.team, roles: p.roles, late: p.late },
    team: null, r1: null, card: null, r3: null, isManager: false, managerName: '',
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
  view.r1 = {
    choice: team.r1.choice, mine: team.r1.votes[p.id] || null, canLock: view.isManager,
    managerName: view.managerName, lockedBy: team.r1.choice ? (team.r1.by ? nameOf(team.r1.by) : 'the host') : '',
    votes: team.members.filter((m) => team.r1.votes[m.id]).map((m) => ({ name: nameOf(m.id), pick: team.r1.votes[m.id], you: m.id === p.id })),
  };
  view.card = team.card || null;
  const fields = {};
  Object.keys(FIELDS).forEach((k) => {
    const role = FIELDS[k];
    fields[k] = {
      value: team.r3.fields[k] || '', role, canEdit: p.roles.includes(role),
      owners: team.members.filter((m) => m.roles.includes(role)).map((m) => nameOf(m.id)),
    };
  });
  view.r3 = { choice: team.r3.choice, canLock: view.isManager, lockedBy: team.r3.choice ? (team.r3.by ? nameOf(team.r3.by) : 'the host') : '', fields };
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
    if (team && team.r1) delete team.r1.votes[p.id];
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

  room.teams = s.teams.map((t) => {
    const r1 = t.r1 && typeof t.r1 === 'object' ? t.r1 : {}, r3 = t.r3 && typeof t.r3 === 'object' ? t.r3 : {};
    const votes = {}, fields = {};
    if (r1.votes && typeof r1.votes === 'object') Object.keys(r1.votes).forEach((k) => { if (has(k) && choice(r1.votes[k])) votes[k] = r1.votes[k]; });
    if (r3.fields && typeof r3.fields === 'object') Object.keys(FIELDS).forEach((k) => { const v = cleanText(r3.fields[k]); if (v) fields[k] = v; });
    return {
      id: t.id, members: t.members.map((m) => ({ id: m.id, roles: m.roles.slice() })),
      r1: { choice: choice(r1.choice), by: has(r1.by) ? r1.by : null, votes },
      card: CARDS.includes(t.card) ? t.card : null,
      r3: { choice: choice(r3.choice), by: has(r3.by) ? r3.by : null, fields },
    };
  });
  // Older pages used 'brief' and 'r1done' as stages.
  let stage = s.stage;
  if (stage === 'brief') stage = 'r1';
  if (stage === 'r1done') { stage = 'r1'; room.closed.r1 = true; }
  room.stage = STAGES.includes(stage) ? stage : 'roles';
  if (s.closed && typeof s.closed === 'object') { room.closed.r1 = room.closed.r1 || s.closed.r1 === true; room.closed.r3 = s.closed.r3 === true; }
  if (Array.isArray(s.deck)) room.deck = s.deck.filter((c) => CARDS.includes(c)).slice(0, 10);
  room.deckSize = room.deck.length + room.teams.filter((t) => t.card).length;
  room.lastDraw = room.teams.some((t) => t.id === s.lastDraw && t.card) ? s.lastDraw : null;
  if (s.pitch && Array.isArray(s.pitch.lineup)) {
    const seen = new Set();
    room.pitch.lineup = s.pitch.lineup.filter((id) => room.teams.some((t) => t.id === id) && !seen.has(id) && seen.add(id)).slice(0, 4);
    room.pitch.idx = Number.isInteger(s.pitch.idx) ? Math.max(0, Math.min(Math.max(0, room.pitch.lineup.length - 1), s.pitch.idx)) : 0;
  }
  if (Number.isInteger(s.simX) && s.simX >= 0 && s.simX <= 5) room.simX = s.simX;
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
    if (room.stage === 'r4') timerPause(room.timers.pitch);
    room.stage = m.stage;
    ensureRound(room);
    const at = STAGES.indexOf(m.stage);
    if (at >= STAGES.indexOf('r2')) room.closed.r1 = true;     // initial decisions are committed before any card is drawn
    if (at >= STAGES.indexOf('r4')) room.closed.r3 = true;
    if (m.stage === 'r3' && !room.closed.r3 && timerUntouched(room.timers.r3)) timerStart(room.timers.r3);
    broadcast(room);
  },
  'host:round'(ws, m) {
    const room = startedRoom(ws); if (!room || (m.round !== 'r1' && m.round !== 'r3')) return;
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
  // Record (or clear) a team's Round 1 decision, e.g. for a paper decision or an offline Business Manager.
  'host:r1'(ws, m) {
    const room = startedRoom(ws); if (!room) return;
    const team = room.teams.find((t) => t.id === m.team); if (!team) return;
    if (m.choice !== null && !CHOICES.includes(m.choice)) return;
    ensureRound(room);
    if (team.card && team.r1.choice && m.choice !== team.r1.choice) return fail(ws, 'locked', 'Team ' + team.id + ' already has its market card, so its initial decision is locked.');
    team.r1.choice = m.choice; team.r1.by = null;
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
  'host:r3'(ws, m) {
    const room = startedRoom(ws); if (!room) return;
    const team = room.teams.find((t) => t.id === m.team); if (!team) return;
    if (m.choice !== null && !CHOICES.includes(m.choice)) return;
    ensureRound(room);
    team.r3.choice = m.choice; team.r3.by = null;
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
    } else if (m.action === 'start') {
      timerStart(t);
      if (room.stage === 'r4' && timerUntouched(room.timers.r4)) timerStart(room.timers.r4);
    } else if (m.action === 'pause') timerPause(t);
    else if (m.action === 'reset') timerReset(t);
    else if (m.action === 'next') { if (P.idx < P.lineup.length - 1) { P.idx++; timerReset(t); } }
    else if (m.action === 'prev') { if (P.idx > 0) { P.idx--; timerReset(t); } }
    else return;
    broadcast(room);
  },
  'host:sim'(ws, m) {
    const room = startedRoom(ws); if (!room || !Number.isInteger(m.x) || m.x < 0 || m.x > 5) return;
    room.simX = m.x;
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

  // Round 1: every member can recommend an option; only the Business Manager locks in the team decision.
  'r1:vote'(ws, m) {
    const s = seat(ws); if (!s || s.room.stage !== 'r1' || s.room.closed.r1 || s.team.card || s.team.r1.choice) return;
    if (m.pick === null) delete s.team.r1.votes[s.p.id]; else if (CHOICES.includes(m.pick)) s.team.r1.votes[s.p.id] = m.pick; else return;
    broadcast(s.room);
  },
  'r1:lock'(ws, m) {
    const s = seat(ws); if (!s) return;
    if (s.room.stage !== 'r1' || s.room.closed.r1 || s.team.card) return fail(ws, 'round_closed', 'Round 1 is closed.');
    if (!s.isManager) return fail(ws, 'not_manager', 'Only the Business Manager can lock in the team decision.');
    if (m.choice === null) { s.team.r1.choice = null; s.team.r1.by = null; }
    else if (CHOICES.includes(m.choice)) { s.team.r1.choice = m.choice; s.team.r1.by = s.p.id; s.team.r1.votes[s.p.id] = m.choice; }
    else return;
    broadcast(s.room);
  },
  // Round 2: the Business Manager draws the team's one market card.
  'r2:draw'(ws) {
    const s = seat(ws); if (!s) return;
    if (s.room.stage !== 'r2') return fail(ws, 'wrong_stage', 'Cards are drawn in Round 2.');
    return fail(ws, 'host_draws', 'The host draws the cards in this game.');
  },
  // Round 3: each role fills in its part of the Business Decision Sheet; the Business Manager locks the final decision.
  'r3:field'(ws, m) {
    const s = seat(ws); if (!s) return;
    if (s.room.stage !== 'r3' || s.room.closed.r3) return fail(ws, 'round_closed', 'Round 3 is closed.');
    if (!Object.prototype.hasOwnProperty.call(FIELDS, m.field) || !s.p.roles.includes(FIELDS[m.field])) return fail(ws, 'not_your_field', 'Another role fills in that answer.');
    const v = cleanText(m.value);
    if (v) s.team.r3.fields[m.field] = v; else delete s.team.r3.fields[m.field];
    broadcast(s.room);
  },
  'r3:lock'(ws, m) {
    const s = seat(ws); if (!s) return;
    if (s.room.stage !== 'r3' || s.room.closed.r3) return fail(ws, 'round_closed', 'Round 3 is closed.');
    if (!s.isManager) return fail(ws, 'not_manager', 'Only the Business Manager can lock in the team decision.');
    if (m.choice === null) { s.team.r3.choice = null; s.team.r3.by = null; }
    else if (CHOICES.includes(m.choice)) { s.team.r3.choice = m.choice; s.team.r3.by = s.p.id; }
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
