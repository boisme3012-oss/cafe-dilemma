'use strict';
// Checks the team and role rules for every group size from 1 to 80 players.
const assert = require('assert');
const g = require('../game');
let checks = 0;
for (let n = 1; n <= 80; n++) {
  for (let rep = 0; rep < 20; rep++) {
    const ids = Array.from({ length: n }, (_, i) => 'p' + i);
    const teams = g.assignTeams(ids, null);
    const flat = teams.flatMap((t) => t.members.map((m) => m.id)).sort();
    assert.deepStrictEqual(flat, ids.slice().sort(), 'everyone is placed exactly once');
    assert.strictEqual(teams.length, Math.max(1, Math.min(10, n, Math.round(n / 4))));
    const sizes = teams.map((t) => t.members.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, 'team sizes differ by at most one');
    for (const t of teams) {
      const all = t.members.flatMap((m) => m.roles);
      for (const r of g.ROLES) assert.ok(all.includes(r), `team of ${t.members.length} covers ${r}`);
      if (t.members.length === 4) assert.deepStrictEqual(t.members.map((m) => m.roles.join()).sort(), ['finance', 'manager', 'marketing', 'operations']);
      if (t.members.length >= 4) assert.ok(t.members.every((m) => m.roles.length === 1));
      assert.strictEqual(t.members.filter((m) => m.roles[0] === 'manager').length, 1, 'one Business Manager per team');
    }
    checks++;
  }
}
// 40 players: ten teams of four
{
  const t = g.assignTeams(Array.from({ length: 40 }, (_, i) => 'p' + i), null);
  assert.strictEqual(t.length, 10); assert.ok(t.every((x) => x.members.length === 4));
}
// randomness: the same player should not always land in the same team or role
{
  const seenTeam = new Set(), seenRole = new Set();
  for (let i = 0; i < 300; i++) {
    const t = g.assignTeams(Array.from({ length: 40 }, (_, k) => 'p' + k), null);
    t.forEach((x) => x.members.forEach((m) => { if (m.id === 'p0') { seenTeam.add(x.id); seenRole.add(m.roles[0]); } }));
  }
  assert.strictEqual(seenTeam.size, 10); assert.strictEqual(seenRole.size, 4);
}
// host override, late arrivals and removals
{
  assert.strictEqual(g.teamCount(23, 10), 10); assert.strictEqual(g.teamCount(3, 10), 3); assert.strictEqual(g.teamCount(0, null), 0);
  const t = g.assignTeams(['a', 'b', 'c', 'd', 'e', 'f', 'g'], null);         // 4 + 3
  const small = t.find((x) => x.members.length === 3);
  assert.ok(small.members.some((m) => m.roles.join() === 'manager,operations'));
  const joined = g.addToSmallest(t, 'late');
  assert.strictEqual(joined, small); assert.ok(small.members.every((m) => m.roles.length === 1));
  assert.deepStrictEqual(small.members.find((m) => m.id === 'late').roles, ['operations']);
  const fin = small.members.find((m) => m.roles[0] === 'finance').id;
  g.removeFromTeams(t, fin);
  assert.ok(small.members.find((m) => m.roles[0] === 'marketing').roles.includes('finance'));
  const five = g.assignTeams(['a', 'b', 'c', 'd', 'e'], 1)[0];
  assert.strictEqual(five.members.filter((m) => m.roles[0] === 'marketing').length, 2);
}
// market deck: always 3 Low, 4 Moderate, 3 High, in a different order each game
{
  const firsts = new Set();
  for (let i = 0; i < 300; i++) {
    const d = g.newDeck();
    assert.strictEqual(d.length, 10);
    assert.deepStrictEqual([d.filter((c) => c === 'low').length, d.filter((c) => c === 'mod').length, d.filter((c) => c === 'high').length], [3, 4, 3]);
    firsts.add(d.join());
  }
  assert.ok(firsts.size > 100, 'decks are shuffled');
}
// four-week results
{
  const on = [[-20000, -20000, -20000, -20000, -20000, -20000], [-500, 19000, 38500, 58000, 77500, 97000], [-21000, -2000, 17000, 36000, 55000, 74000], [-40000, -21000, -2000, 17000, 36000, 55000]];
  for (let w = 0; w < 4; w++) for (let r = 0; r <= 5; r++) {
    assert.strictEqual(Math.round(g.dailyOn(w, r)), on[w][r], `week ${w + 1}, real demand ${r}`);
    assert.strictEqual(g.dailyFor(w, 'A', r), 0);
    assert.strictEqual(Math.round(g.dailyFor(w, 'B', r)), on[w][r]);
    assert.strictEqual(Math.round(g.weekFor(w, 'B', r)), on[w][r] * 7);
    assert.strictEqual(Math.round(g.weekFor(w, 'C', r)), on[w][r] * 7 / 2 - 5000, 'a pilot runs at half scale and costs VND 5,000 for the week');
    assert.strictEqual(g.weekFor(w, 'A', r), 0);
  }
  const allB = [-570500, -168000, 234500, 637000, 1039500, 1442000];
  // launch week: the same for every team, known without a market card; later weeks need the card
  assert.strictEqual(g.weekFor(0, 'B', null), -140000); assert.strictEqual(g.weekFor(0, 'C', undefined), -75000); assert.strictEqual(g.weekFor(0, 'A', null), 0);
  assert.strictEqual(g.weekFor(1, 'B', null), null); assert.strictEqual(g.weekFor(2, 'C', undefined), null); assert.strictEqual(g.weekFor(3, 'A', null), 0);
  for (let r = 0; r <= 5; r++) assert.strictEqual(g.result(['B', 'B', 'B', 'B'], r).total, allB[r]);
  for (let r = 0; r <= 5; r++) assert.strictEqual(g.result(['A', 'A', 'A', 'A'], r).total, 0, 'never accepting changes nothing');
  assert.strictEqual(g.result(['B', 'B', 'A', null], 1).total, -7000);
  assert.strictEqual(g.result(['C', 'B', 'B', 'A'], 2).total, 173750);
  assert.strictEqual(g.result(['B', 'B', 'B', 'B'], null), null, 'no result without a market card');
  assert.deepStrictEqual(g.effective([null, 'C', null, 'A']), ['A', 'A', 'A', 'A'], 'Round 2 has no decision of its own; Round 1 defaults to A');
  assert.deepStrictEqual(g.effective(['C', null, null, null]), ['C', 'C', 'A', 'A'], 'a pilot is not renewed by itself');
  assert.deepStrictEqual(g.effective(['A', null, 'C', null]), ['A', 'A', 'C', 'A'], 'a team that waited may run its pilot in Round 3');
  assert.deepStrictEqual(g.effective(['B', null, 'C', 'C']), ['B', 'B', 'B', 'B'], 'no pilot after MoMo was already on, and never in Round 4');
  assert.deepStrictEqual([g.allowed(0), g.allowed(1), g.allowed(2, 'A'), g.allowed(2, 'B'), g.allowed(2, 'C'), g.allowed(3, 'A')], [['A', 'B', 'C'], [], ['A', 'B', 'C'], ['A', 'B'], ['A', 'B'], ['A', 'B']]);
  assert.deepStrictEqual(g.effective(['B', null, null, null]), ['B', 'B', 'B', 'B']);
  const w = g.result(['B', 'C', 'A', 'B'], 3);
  assert.deepStrictEqual(w.weeks.map((x) => x.total), [-140000, 406000, 0, 119000]); assert.strictEqual(w.total, 385000);
  for (const [card, [lo, hi]] of Object.entries(g.RANGE)) {
    const seen = new Set();
    for (let i = 0; i < 400; i++) { const v = g.realFor(card); assert.ok(v >= lo && v <= hi, 'real demand stays inside the card range'); seen.add(v); }
    assert.strictEqual(seen.size, hi - lo + 1, 'both ends of the range come up');
  }
}
console.log('logic tests passed:', checks, 'random assignments checked for 1 to 80 players');
