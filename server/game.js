'use strict';
// Pure game rules: how players are split into teams and which role each one gets.
const crypto = require('crypto');

const ROLES = ['manager', 'finance', 'marketing', 'operations'];
const EXTRA = ['marketing', 'finance', 'operations'];           // roles handed to a 5th, 6th, 7th member
const PARTNER = { operations: 'manager', manager: 'operations', finance: 'marketing', marketing: 'finance' };
const MAX_TEAMS = 10;                                           // the market deck has ten cards
const TEAM_SIZE = 4;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function autoTeamCount(n) {
  return Math.max(1, Math.min(MAX_TEAMS, Math.round(n / TEAM_SIZE)));
}

// target = null means "auto". Never more teams than players, never more than ten.
function teamCount(n, target) {
  if (n <= 0) return 0;
  const t = target || autoTeamCount(n);
  return Math.max(1, Math.min(MAX_TEAMS, n, t));
}

function teamSizes(n, target) {
  const t = teamCount(n, target);
  const sizes = [];
  for (let i = 0; i < t; i++) sizes.push(Math.floor(n / t) + (i < n % t ? 1 : 0));
  return sizes;
}

function primaryFor(index) {
  return index < ROLES.length ? ROLES[index] : EXTRA[(index - ROLES.length) % EXTRA.length];
}

// Everyone keeps their first role. Any of the four roles nobody holds is added as a second
// role, so a team of three (or two, or one) still covers all four seats at the table.
function rebalance(members) {
  for (const m of members) m.roles = [m.roles[0]];
  const covered = new Set(members.map((m) => m.roles[0]));
  for (const r of ROLES) {
    if (covered.has(r) || !members.length) continue;
    const min = Math.min(...members.map((m) => m.roles.length));
    const cands = members.filter((m) => m.roles.length === min);
    const pick = cands.find((m) => m.roles[0] === PARTNER[r]) || cands[0];
    pick.roles.push(r);
  }
  return members;
}

function assignTeams(ids, target) {
  const order = shuffle(ids.slice());
  const t = teamCount(order.length, target);
  const teams = Array.from({ length: t }, (_, i) => ({ id: i + 1, members: [] }));
  order.forEach((id, i) => {
    const team = teams[i % t];
    team.members.push({ id, roles: [primaryFor(team.members.length)] });
  });
  teams.forEach((team) => rebalance(team.members));
  return teams;
}

// A late arrival joins the smallest team and takes a seat nobody holds as a first role.
function addToSmallest(teams, id) {
  if (!teams.length) return null;
  const min = Math.min(...teams.map((t) => t.members.length));
  const cands = teams.filter((t) => t.members.length === min);
  const team = cands[crypto.randomInt(cands.length)];
  const held = new Set(team.members.map((m) => m.roles[0]));
  const free = ROLES.find((r) => !held.has(r));
  const role = free || EXTRA[Math.max(0, team.members.length - ROLES.length) % EXTRA.length];
  team.members.push({ id, roles: [role] });
  rebalance(team.members);
  return team;
}

// The market deck: exactly ten cards, shuffled once per game.
function newDeck() {
  return shuffle(['low', 'low', 'low', 'mod', 'mod', 'mod', 'mod', 'high', 'high', 'high']);
}

function removeFromTeams(teams, id) {
  for (const team of teams) {
    const i = team.members.findIndex((m) => m.id === id);
    if (i >= 0) {
      team.members.splice(i, 1);
      rebalance(team.members);
      return team;
    }
  }
  return null;
}

/* ---------- the four-week result ----------
 * Each round is one week at Campus Café. A = no MoMo that week, B = MoMo on, C = MoMo on as a pilot.
 * All figures are hypothetical.
 */
const ROUNDS = ['r1', 'r2', 'r3', 'r4'];
// Each market card states exactly how many extra orders a day MoMo brings (no range, nothing hidden).
const RANGE = { low: [1, 1], mod: [2, 2], high: [4, 4] };
const PROFIT = 20000, ORDER_VALUE = 50000, SWITCHING = 40, PILOT_COST = 5000, DAYS = 7;
const WEEKS = [
  { fee: 0.01, rush: 0, launch: true },   // week 1: launch week. 40 existing orders switch to MoMo; no new orders come yet
  { fee: 0.01, rush: 1 },   // week 2: new orders start (the market card) and the rush-hour benefit adds one more
  { fee: 0.02, rush: 1 },   // week 3: the launch fee ends
  { fee: 0.02, rush: 0 },   // week 4: bank QR confirms instantly too, so the rush-hour benefit is gone
];
// The real number of extra orders a day behind a market card, picked when the card is drawn.
function realFor(card) {
  const r = RANGE[card]; if (!r) return null;
  return crypto.randomInt(r[0], r[1] + 1);
}
// Daily change in profit for one week (0-based index) with MoMo on.
function dailyOn(week, real) {
  const w = WEEKS[week], extra = w.launch ? 0 : real + w.rush;
  return extra * PROFIT - (SWITCHING + extra) * ORDER_VALUE * w.fee;
}
// A pilot week runs MoMo exactly like B; the pilot itself costs PILOT_COST once for that week.
// Returns null while the result cannot be known yet (a week after launch for a team without a market card).
function weekFor(week, choice, real) {
  if (choice !== 'B' && choice !== 'C') return 0;
  if (!WEEKS[week].launch && !Number.isInteger(real)) return null;
  return dailyOn(week, real) * DAYS - (choice === 'C' ? PILOT_COST : 0);
}
function dailyFor(week, choice, real) {
  if (choice === 'B') return dailyOn(week, real);
  if (choice === 'C') return dailyOn(week, real);
  return 0;
}
// A team that did not lock a decision in a round keeps the previous week's decision; with none at all it stays without MoMo.
function effective(choices) {
  const out = []; let prev = 'A';
  choices.forEach((c) => { prev = c === 'A' || c === 'B' || c === 'C' ? c : prev; out.push(prev); });
  return out;
}
function result(choices, real) {
  if (!Number.isInteger(real)) return null;
  const eff = effective(choices);
  const weeks = eff.map((c, i) => { const daily = dailyFor(i, c, real); return { choice: c, daily, total: weekFor(i, c, real) }; });
  return { weeks, total: weeks.reduce((a, w) => a + w.total, 0) };
}

module.exports = { ROLES, MAX_TEAMS, newDeck, shuffle, autoTeamCount, teamCount, teamSizes, rebalance, assignTeams, addToSmallest, removeFromTeams,
  ROUNDS, RANGE, WEEKS, PILOT_COST, DAYS, realFor, dailyOn, dailyFor, weekFor, effective, result };
