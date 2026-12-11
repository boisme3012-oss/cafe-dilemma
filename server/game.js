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

module.exports = { ROLES, MAX_TEAMS, newDeck, shuffle, autoTeamCount, teamCount, teamSizes, rebalance, assignTeams, addToSmallest, removeFromTeams };
