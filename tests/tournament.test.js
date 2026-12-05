// Run: node --test tests/
// Cases use real results from DP HKS 2026 (Excel files) wherever possible.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POOL_ORDER, isRoundRobin, splitIntoPools, splitEvenly, poolMatches, systemCode, shuffle, seededRandom,
  boutResult, rankPool, KO_TEMPLATES, KO_VARIANTS, parseTemplate, getTemplate,
  validateTemplate, resolveBracket, matchRounds, teamMatchResult,
} from '../src/lib/tournament/index.js';

// Helpers: build a bout from Excel-style strings ("MK", hansoku count).
const ev = (side, s) => [...s].map((type) => ({ side, type }));
const bout = (red = '', white = '', { rh = 0, wh = 0, decision } = {}) => ({
  events: [
    ...ev('red', red), ...ev('white', white),
    ...Array(rh).fill({ side: 'red', type: 'hansoku' }),
    ...Array(wh).fill({ side: 'white', type: 'hansoku' }),
  ],
  decision,
});

test('pool fight orders are complete round-robins', () => {
  for (const [size, order] of Object.entries(POOL_ORDER)) {
    assert.ok(isRoundRobin(order, Number(size)), `size ${size}`);
  }
});

test('splitIntoPools works like SplitIntoPools macro', () => {
  assert.deepEqual(splitIntoPools(['a', 'b', 'c', 'd', 'e'], 3), [['a', 'b', 'c'], ['d', 'e']]);
  assert.equal(splitIntoPools(Array.from({ length: 15 }, (_, i) => i), 3).length, 5);
  assert.equal(systemCode(5, 2), 'K052');
  assert.equal(systemCode(11, 1), 'K111');
});

test('seeded shuffle is reproducible', () => {
  const a = shuffle([1, 2, 3, 4, 5, 6], seededRandom(42));
  const b = shuffle([1, 2, 3, 4, 5, 6], seededRandom(42));
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort(), [1, 2, 3, 4, 5, 6]);
});

test('pool matches for DAN M pool 1 match the Excel labels', () => {
  const m = poolMatches(['RENDULIĆ', 'MERLAK', 'KOŠUTIĆ'], 1);
  assert.deepEqual(m.map((x) => [x.label, x.red, x.white]), [
    ['F-P1.1', 'RENDULIĆ', 'MERLAK'],
    ['F-P1.2', 'KOŠUTIĆ', 'MERLAK'],
    ['F-P1.3', 'KOŠUTIĆ', 'RENDULIĆ'],
  ]);
});

test('bout scoring: ippon count, draw, hansoku and decision', () => {
  assert.equal(boutResult(bout('KK', '')).winner, 'red');
  assert.equal(boutResult(bout('', '')).draw, true);
  // second hansoku gives the opponent an ippon
  const r = boutResult(bout('M', '', { wh: 2 }));
  assert.equal(r.redIppons, 2);
  assert.equal(boutResult(bout('M', '', { wh: 2 }), { autoHansokuIppon: false }).redIppons, 1);
  assert.equal(boutResult(bout('', '', { decision: 'white' })).winner, 'white');
});

test('DAN M pool 1 (DP26): tie for 2nd → ipponshobu KOŠUTIĆ vs MERLAK, MERLAK wins', () => {
  const members = ['RENDULIĆ', 'MERLAK', 'KOŠUTIĆ'];
  const matches = [
    { red: 'RENDULIĆ', white: 'MERLAK', bout: bout('KK', '') },
    { red: 'KOŠUTIĆ', white: 'MERLAK', bout: bout('', '') },
    { red: 'KOŠUTIĆ', white: 'RENDULIĆ', bout: bout('', 'MM') },
  ];
  const first = rankPool({ members, matches, expectedMatches: 3, advancing: 2 });
  assert.equal(first.status, 'ipponshobu');
  assert.equal(first.ipponshobu.place, 2);
  assert.deepEqual([...first.ipponshobu.between].sort(), ['KOŠUTIĆ', 'MERLAK']);

  const after = rankPool({
    members,
    matches: [...matches, { kind: 'ipponshobu', label: 'F-P1.D', red: 'KOŠUTIĆ', white: 'MERLAK', bout: bout('', 'M') }],
    expectedMatches: 3,
    advancing: 2,
  });
  assert.equal(after.status, 'decided');
  assert.deepEqual(after.ranking.slice(0, 2), ['RENDULIĆ', 'MERLAK']);
});

test('pool with 1 advancing ignores a tie for 2nd', () => {
  const members = ['A', 'B', 'C'];
  const matches = [
    { red: 'A', white: 'B', bout: bout('M', '') },
    { red: 'C', white: 'B', bout: bout('', '') },
    { red: 'C', white: 'A', bout: bout('', 'M') },
  ];
  assert.equal(rankPool({ members, matches, expectedMatches: 3, advancing: 1 }).status, 'decided');
});

test('three-way tie → replay ("Ponovi pool")', () => {
  const members = ['A', 'B', 'C'];
  const matches = [
    { red: 'A', white: 'B', bout: bout('', '') },
    { red: 'C', white: 'B', bout: bout('', '') },
    { red: 'C', white: 'A', bout: bout('', '') },
  ];
  assert.equal(rankPool({ members, matches, expectedMatches: 3 }).status, 'replay');
});

test('incomplete pool is not ranked', () => {
  const r = rankPool({ members: ['A', 'B', 'C'], matches: [{ red: 'A', white: 'B', bout: bout('M') }], expectedMatches: 3 });
  assert.equal(r.status, 'incomplete');
});

test('all standard KO templates are structurally valid', () => {
  for (const [code, lines] of Object.entries(KO_TEMPLATES)) {
    const pools = Number(code.slice(1, 3));
    const adv = Number(code.slice(3));
    assert.deepEqual(validateTemplate(parseTemplate(lines), pools, adv), [], code);
  }
  for (const [key, lines] of Object.entries(KO_VARIANTS)) {
    const code = key.split('@')[0];
    assert.deepEqual(validateTemplate(parseTemplate(lines), Number(code.slice(1, 3)), Number(code.slice(3))), [], key);
  }
});

test('validator catches same-pool entries in one half', () => {
  const bad = parseTemplate(['01 011 012', '02 021 022', '03 W01 W02']);
  assert.ok(validateTemplate(bad, 2, 2).some((p) => p.includes('same half')));
});

test('KO rounds: K052 has 2 preliminaries, final is match 9', () => {
  const rounds = matchRounds(getTemplate('K052'));
  assert.equal(rounds.get(9), 1);
  assert.equal(rounds.get(7), 2);
  assert.equal(rounds.get(8), 2);
  assert.equal(rounds.get(1), 4);
});

test('DAN M KO (DP26 variant): bracket resolves to TORKONJAK vs BAN final', () => {
  const t = parseTemplate(KO_VARIANTS['K052@DP26-DAN-M']);
  const pools = {
    '011': 'RENDULIĆ', '012': 'MERLAK', '021': 'BAN', '022': 'CUKAR', '031': 'TORKONJAK',
    '032': 'VEJVODA', '041': 'KOSOR', '042': 'TRAVICA', '051': 'VUKELIĆ', '052': 'PERKOVIĆ',
  };
  const results = {
    1: bout('M', 'MK', { rh: 1 }), // TRAVICA – CUKAR → CUKAR
    2: bout('', 'M'), // MERLAK – PERKOVIĆ → PERKOVIĆ (from SHIAIJO2 copy)
    3: bout('M', '', { rh: 1 }), // RENDULIĆ – VUKELIĆ
    4: bout('M', ''), // TORKONJAK – CUKAR
    5: bout('', 'KT'), // PERKOVIĆ – KOSOR → KOSOR
    6: bout('', 'DD'), // VEJVODA – BAN → BAN
    7: bout('', 'M'), // RENDULIĆ – TORKONJAK → TORKONJAK
    8: bout('', 'K', { rh: 1 }), // KOSOR – BAN (encho) → BAN
  };
  const b = resolveBracket(t, pools, results);
  assert.equal(b[8].red, 'TORKONJAK');
  assert.equal(b[8].white, 'BAN');
  assert.equal(b[8].winner, null);
  assert.equal(b[3].white, 'CUKAR');
});

test('team match F1 (DP26): RIJEKA 3 beats SPALATO 3 2:1', () => {
  const r = teamMatchResult([
    { position: 'senpo', bout: bout('', 'MM') },
    { position: 'chuken', bout: bout('MM', '') },
    { position: 'taisho', bout: bout('M', '', { wh: 2 }) }, // HM vs DD in Excel
  ]);
  assert.equal(r.winner, 'red');
  assert.equal(r.redWins, 2);
  assert.equal(r.whiteWins, 1);
});

test('team tie on wins and ippons needs daihyōsen', () => {
  const bouts = [
    { position: 'senpo', bout: bout('M', '') },
    { position: 'chuken', bout: bout('', 'K') },
    { position: 'taisho', bout: bout('', '') },
  ];
  assert.equal(teamMatchResult(bouts).needsDaihyosen, true);
  assert.equal(teamMatchResult([...bouts, { position: 'daihyosen', bout: bout('', 'M') }]).winner, 'white');
});

// --- draw ------------------------------------------------------------------
import { buildDraw, directKoQualifiers, smallCategoryFormats, drawFromPools, swapEntries, moveEntry } from '../src/lib/tournament/index.js';

test('draw: 15 entries, pools of 3, 2 advancing → K052 with 15 pool matches', () => {
  const ids = Array.from({ length: 15 }, (_, i) => `e${i}`);
  const d = buildDraw(ids, { poolSize: 3, advancing: 2 }, 123);
  assert.equal(d.pools.length, 5);
  assert.equal(d.poolMatches.length, 15);
  assert.equal(d.koCode, 'K052');
  assert.equal(d.koTemplate.length, 9);
  assert.deepEqual(d.problems, []);
  assert.deepEqual(buildDraw(ids, { poolSize: 3, advancing: 2 }, 123).pools, d.pools);
});

test('draw: Dan Ž style (3 entries, pools only) has no KO', () => {
  const d = buildDraw(['a', 'b', 'c'], { poolSize: 3, advancing: 0 }, 1);
  assert.equal(d.koCode, null);
  assert.equal(d.poolMatches.length, 3);
});

test('draw: Junior B style (5 entries) → pools 3+2, K022', () => {
  const d = buildDraw(['a', 'b', 'c', 'd', 'e'], { poolSize: 3, advancing: 2 }, 7);
  assert.deepEqual(d.pools.map((p) => p.length), [3, 2]);
  assert.equal(d.koCode, 'K022');
  assert.deepEqual(d.problems, []);
});

test('draw: team direct KO with 11 teams → K111, qualifiers per pool', () => {
  const ids = Array.from({ length: 11 }, (_, i) => `t${i}`);
  const d = buildDraw(ids, { poolSize: 1, advancing: 2 }, 5);
  assert.equal(d.directKo, true);
  assert.equal(d.koCode, 'K111');
  assert.equal(d.poolMatches.length, 0);
  const q = directKoQualifiers(d.pools);
  assert.equal(Object.keys(q).length, 11);
  assert.equal(q['011'], d.pools[0][0]);
});

test('draw: missing template is reported', () => {
  const ids = Array.from({ length: 51 }, (_, i) => `e${i}`);
  const d = buildDraw(ids, { poolSize: 3, advancing: 2 }, 1); // K172 (17 pools)
  assert.ok(d.problems.some((p) => p.includes('K172')));
});

test('draw: 3 entries cannot go to KO (direct KO or several pools), only one pool + final of its top two', () => {
  for (const settings of [{ poolSize: 1, advancing: 1 }, { poolSize: 3, advancing: 1 }, { poolSize: 2, advancing: 1 }, { poolSize: 2, advancing: 2 }]) {
    const d = buildDraw(['a', 'b', 'c'], settings, 1);
    assert.ok(d.problems.some((p) => p.includes('3 entries')), JSON.stringify(settings));
  }
  const rr = buildDraw(['a', 'b', 'c'], { poolSize: 3, advancing: 0 }, 1);
  assert.deepEqual(rr.problems, []);
  assert.deepEqual(buildDraw(['a', 'b', 'c'], { poolSize: 3, advancing: 2 }, 1).problems, []);
});

test('draw: small category formats (3 → round robin or + final, 4 → round robin or direct KO)', () => {
  assert.deepEqual(smallCategoryFormats(3).map((f) => f.key), ['roundRobin', 'roundRobinFinal']);
  assert.deepEqual(smallCategoryFormats(4).map((f) => f.key), ['roundRobin', 'directKo']);
  assert.equal(smallCategoryFormats(5), null);
  for (const n of [3, 4]) {
    for (const f of smallCategoryFormats(n)) {
      const d = buildDraw(Array.from({ length: n }, (_, i) => `e${i}`), f, 9);
      assert.deepEqual(d.problems, [], `${n} ${f.key}`);
    }
  }
  const rrf = buildDraw(['a', 'b', 'c'], smallCategoryFormats(3)[1], 9);
  assert.equal(rrf.poolMatches.length, 3);
  assert.equal(rrf.koCode, 'K012');
  assert.equal(rrf.koTemplate.length, 1);
  const ko4 = buildDraw(['a', 'b', 'c', 'd'], smallCategoryFormats(4)[1], 9);
  assert.equal(ko4.koCode, 'K041');
  const rr4 = buildDraw(['a', 'b', 'c', 'd'], smallCategoryFormats(4)[0], 9);
  assert.equal(rr4.poolMatches.length, 6);
  assert.equal(rr4.koCode, null);
});

test('splitEvenly: same pool count as SplitIntoPools, sizes differ by at most one', () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => i);
  assert.deepEqual(splitEvenly(ids(7), 3).map((p) => p.length), [3, 2, 2]);
  assert.deepEqual(splitEvenly(ids(5), 3).map((p) => p.length), [3, 2]);
  assert.deepEqual(splitEvenly(ids(10), 4).map((p) => p.length), [4, 3, 3]);
  assert.deepEqual(splitEvenly(ids(15), 3).map((p) => p.length), [3, 3, 3, 3, 3]);
  assert.deepEqual(splitEvenly(ids(11), 1).map((p) => p.length), Array(11).fill(1));
  for (let n = 2; n <= 60; n += 1) {
    for (const size of [2, 3, 4, 5]) {
      const pools = splitEvenly(ids(n), size);
      assert.equal(pools.length, splitIntoPools(ids(n), size).length);
      assert.deepEqual(pools.flat(), ids(n));
    }
  }
});

test('draw: 7 entries, pools of 3 → 3+2+2 (no single-person pool), K032', () => {
  const d = buildDraw(['a', 'b', 'c', 'd', 'e', 'f', 'g'], { poolSize: 3, advancing: 2 }, 3);
  assert.deepEqual(d.pools.map((p) => p.length), [3, 2, 2]);
  assert.equal(d.koCode, 'K032');
  assert.deepEqual(d.problems, []);
});

test('manual edit: swap and move keep entries, drawFromPools recomputes matches', () => {
  const settings = { poolSize: 3, advancing: 2 };
  const pools = [['a', 'b', 'c'], ['d', 'e', 'f']];
  const swapped = swapEntries(pools, 'a', 'f');
  assert.deepEqual(swapped, [['f', 'b', 'c'], ['d', 'e', 'a']]);
  assert.deepEqual(pools, [['a', 'b', 'c'], ['d', 'e', 'f']]); // not mutated
  const d = drawFromPools(swapped, settings);
  assert.equal(d.seed, null);
  assert.equal(d.poolMatches[0].red, 'f');
  const moved = moveEntry(pools, 'a', 1);
  assert.deepEqual(moved, [['b', 'c'], ['d', 'e', 'f', 'a']]);
  assert.deepEqual(drawFromPools(moved, settings).problems, []);
  const emptied = moveEntry(moveEntry(pools, 'a', 1), 'b', 1);
  assert.ok(drawFromPools(moveEntry(emptied, 'c', 1), settings).problems.some((p) => p.includes('empty')));
  assert.equal(moveEntry(pools, 'zz', 0), pools);
});

// --- placement: tiers and clubs ---------------------------------------------
import { poolMeetingRound, analyzePlacement } from '../src/lib/tournament/placement.js';
import { getTemplate as tpl } from '../src/lib/tournament/ko.js';

const people = (n, clubOf = () => '', tierOf = () => null) => Array.from({ length: n }, (_, i) => ({
  id: `p${i}`, club: clubOf(i), tier: tierOf(i),
}));
const poolOf = (d, id) => d.pools.findIndex((p) => p.includes(id));
const TOP4 = [1, 2, 3, 3];

test('meeting round: K022 pool winners meet only in the final', () => {
  assert.equal(poolMeetingRound(tpl('K022'))(0, 1), 1);
  const k041 = poolMeetingRound(tpl('K041'));
  assert.equal(k041(0, 1), 2); // 011 vs 021 = semifinal
  assert.equal(k041(0, 2), 1);
});

function checkTop(n, topCount, seeds = [1, 2, 3, 42, 99]) {
  for (const s of seeds) {
    const d = buildDraw(people(n, () => '', (i) => TOP4[i] ?? null), { poolSize: 3, advancing: 2 }, s);
    const meet = poolMeetingRound(d.koTemplate);
    const pools = Array.from({ length: topCount }, (_, i) => poolOf(d, `p${i}`));
    assert.equal(new Set(pools).size, topCount, `seed ${s}`);
    assert.equal(meet(pools[0], pools[1]), 1, `champion and runner-up only in the final (seed ${s})`);
    for (let a = 0; a < topCount; a += 1) {
      for (let b = a + 1; b < topCount; b += 1) assert.ok(meet(pools[a], pools[b]) <= 2, `seed ${s}`);
    }
    assert.deepEqual(d.warnings, []);
    assert.deepEqual(d.problems, []);
  }
}

test('tiers 1-3: champion, runner-up and two thirds in 24 (K082) never meet before the semifinal', () => {
  checkTop(24, 4);
});

test('tiers 1-3: K052 (15) keeps 4 top entries apart until the semifinal (rebuilt template, 2026-11-26)', () => {
  const d3 = buildDraw(people(15, () => '', (i) => [1, 2, 3][i] ?? null), { poolSize: 3, advancing: 2 }, 1);
  assert.deepEqual(d3.warnings, []);
  const d = buildDraw(people(15, () => '', (i) => TOP4[i] ?? null), { poolSize: 3, advancing: 2 }, 1);
  assert.equal(new Set([0, 1, 2, 3].map((i) => poolOf(d, `p${i}`))).size, 4);
  assert.deepEqual(d.warnings, []);
});

test('tiers 1-3: direct KO with 8 (K081) puts champion and runner-up in opposite halves', () => {
  const d = buildDraw(people(8, () => '', (i) => [1, 2][i] ?? null), { poolSize: 1, advancing: 1 }, 5);
  assert.equal(poolMeetingRound(d.koTemplate)(poolOf(d, 'p0'), poolOf(d, 'p1')), 1);
});

test('tiers 4-6: spread evenly — 4 pools, 4 strong → one strong per pool', () => {
  for (const s of [1, 2, 3]) {
    const d = buildDraw(people(12, () => '', (i) => (i < 4 ? 4 : i < 8 ? 5 : 6)), { poolSize: 3, advancing: 2 }, s);
    for (const p of d.pools) {
      assert.deepEqual(p.map((id) => Math.floor(Number(id.slice(1)) / 4)).sort(), [0, 1, 2], `seed ${s}`);
    }
  }
});

test('tiers 4-6: pools with a top seed get the fewest strong players', () => {
  // 4 pools: 2 top seeds, 2 strong → strong ones go to the two pools without a top seed
  const d = buildDraw(people(12, () => '', (i) => [1, 2, 4, 4][i] ?? 6), { poolSize: 3, advancing: 2 }, 9);
  const topPools = new Set([poolOf(d, 'p0'), poolOf(d, 'p1')]);
  assert.ok(!topPools.has(poolOf(d, 'p2')) && !topPools.has(poolOf(d, 'p3')));
});

test('clubs: 9 people from 3 clubs in pools of 3 → no pool shares a club', () => {
  const club = (i) => ['RIJEKA', 'ZAGREB', 'SPLIT'][i % 3];
  for (const s of [1, 7, 123]) {
    const d = buildDraw(people(9, club), { poolSize: 3, advancing: 2 }, s);
    for (const p of d.pools) assert.equal(new Set(p.map((id) => club(Number(id.slice(1))))).size, 3);
    assert.deepEqual(d.warnings, []);
  }
});

test('clubs: fixed by swapping within the same tier, balance kept', () => {
  // two strong from RIJEKA, two strong from ZAGREB, rest medium from other clubs
  const club = (i) => ['RIJEKA', 'RIJEKA', 'ZAGREB', 'ZAGREB'][i] ?? `K${i}`;
  for (const s of [1, 2, 3, 4]) {
    const d = buildDraw(people(12, club, (i) => (i < 4 ? 4 : 5)), { poolSize: 3, advancing: 2 }, s);
    assert.deepEqual(d.warnings, [], `seed ${s}`);
    for (const p of d.pools) assert.equal(p.filter((id) => Number(id.slice(1)) < 4).length, 1, `seed ${s}`);
  }
});

test('clubs: if same-tier swaps are not enough, the 4/5/6 balance is dropped', () => {
  // 2 pools of 3; RIJEKA has both strong players → only a cross-tier swap separates them
  const club = (i) => ['RIJEKA', 'RIJEKA', 'RIJEKA', 'A', 'B', 'C'][i];
  const tier = (i) => [4, 4, 5, 5, 6, 6][i];
  // the fourth entry (A, tier 5) cannot help alone; check the result has at most one RIJEKA pair
  const d = buildDraw(people(6, club, tier), { poolSize: 3, advancing: 2 }, 3);
  const rijekaPerPool = d.pools.map((p) => p.filter((id) => club(Number(id.slice(1))) === 'RIJEKA').length);
  assert.deepEqual(rijekaPerPool.sort(), [1, 2]);
  // strong RIJEKA pair split even though that puts tiers unevenly
  const strongPools = new Set([poolOf(d, 'p0'), poolOf(d, 'p1')]);
  assert.equal(strongPools.size, 2);
});

test('clubs: tiers 1-3 never swap with lower tiers to fix clubs', () => {
  // champion and a strong player from the same club; both pools must hold one top tier
  const club = (i) => (i === 0 || i === 2 ? 'RIJEKA' : `K${i}`);
  const d = buildDraw(people(6, club, (i) => [1, 2, 4, 5, 6, 6][i]), { poolSize: 3, advancing: 2 }, 2);
  assert.notEqual(poolOf(d, 'p0'), poolOf(d, 'p1'));
  assert.deepEqual(d.warnings, []);
});

test('clubs: direct KO avoids same-club first matches', () => {
  const d = buildDraw(people(8, (i) => `K${i % 4}`), { poolSize: 1, advancing: 1 }, 11);
  assert.deepEqual(d.warnings, []);
});

test('impossible separation is reported, draw is still valid and reproducible', () => {
  const entries = people(6, (i) => (i < 5 ? 'RIJEKA' : 'ZAGREB'));
  const d = buildDraw(entries, { poolSize: 3, advancing: 2 }, 3);
  assert.deepEqual(d.problems, []);
  assert.ok(d.warnings.some((w) => w.includes('RIJEKA')));
  assert.deepEqual(buildDraw(entries, { poolSize: 3, advancing: 2 }, 3).pools, d.pools);
  assert.deepEqual(d.pools.flat().sort(), entries.map((e) => e.id).sort());
});

test('manual edit keeps warnings up to date', () => {
  const entries = people(6, (i) => ['A', 'B', 'C'][i % 3], (i) => [1, 2][i] ?? null);
  const d = buildDraw(entries, { poolSize: 3, advancing: 2 }, 1);
  assert.deepEqual(d.warnings, []);
  const mate = d.pools[poolOf(d, 'p0')].find((id) => id !== 'p0');
  const together = drawFromPools(swapEntries(d.pools, 'p1', mate), { poolSize: 3, advancing: 2 }, null, d.meta);
  assert.ok(together.warnings.some((w) => w.includes('1 (champion) and 2 (runner-up)')));
  assert.equal(analyzePlacement(d.pools, d.meta, d.koTemplate, false).length, 0);
});

test('bracket labels: P pool.place, W/L match refs, # in a direct KO, short round names', async () => {
  const { slotLabel, roundShort } = await import('../src/lib/tournament/ko.js');
  assert.equal(slotLabel('011'), 'P1.1');
  assert.equal(slotLabel('042'), 'P4.2');
  assert.equal(slotLabel('122'), 'P12.2');
  assert.equal(slotLabel('W5'), 'W05');
  assert.equal(slotLabel('W12'), 'W12');
  assert.equal(slotLabel('L4'), 'L04');
  assert.equal(slotLabel('051', true), '#5');
  assert.deepEqual([1, 2, 3, 4].map(roundShort), ['Final', '1/2 final', '1/4 final', '1/8 final']);
});

// --- shiaijo plan ------------------------------------------------------------
import { poolCourts, koCourts, drawCourts, plannedFights, courtSeconds } from '../src/lib/tournament/courts.js';

test('courts: pools spread over the category courts by fight count', () => {
  assert.deepEqual(poolCourts([3, 3, 3, 3, 3], [1, 2]), [1, 2, 1, 2, 1]);
  assert.deepEqual(poolCourts([3, 2, 2], [1, 2]), [1, 2, 2]); // 3 fights vs 1+1
  assert.deepEqual(poolCourts([3, 3], [4]), [4, 4]);
});

test('courts: KO halves on their own court, final on the first court', () => {
  const k = koCourts(tpl('K042'), [1, 2]);
  // K042 final is W05-W06 (top half first, 2026-11-26): the W05 half (01, 02, 05) on court 1, the W06 half (03, 04, 06) on court 2
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map((n) => k.get(n)), [1, 1, 2, 2, 1, 2, 1]);
  const one = koCourts(tpl('K042'), [3]);
  assert.ok([...one.values()].every((c) => c === 3));
});

test('courts: drawCourts for a direct KO keeps all entries on the first court', () => {
  const d = buildDraw(Array.from({ length: 8 }, (_, i) => `e${i}`), { poolSize: 1, advancing: 1 }, 1);
  const c = drawCourts(d, [2, 1]);
  assert.ok(c.pool.every((x) => x === 1));
  assert.equal(c.ko.get(7), 1);
  assert.equal(c.ko.get(4), 2);
});

test('courts: planned fights and seconds per court', () => {
  const fights = plannedFights(15, { poolSize: 3, advancing: 2 }, [1, 2]);
  assert.equal(fights.filter((f) => f.phase === 'pool').length, 15);
  assert.equal(fights.filter((f) => f.phase === 'final').length, 1);
  assert.equal(fights.length, 15 + 9);
  const secs = courtSeconds(fights, { pool_fight_seconds: 180, ko_fight_seconds: 180, final_fight_seconds: 240 });
  assert.equal([...secs.values()].reduce((a, b) => a + b, 0), 23 * 180 + 240);
  assert.deepEqual(plannedFights(1, { poolSize: 3, advancing: 2 }, [1]), []);
});

test('courts: KO on other courts than the pools, final on the first KO court', async () => {
  const { courtPlan } = await import('../src/lib/tournament/courts.js');
  const d = buildDraw(Array.from({ length: 12 }, (_, i) => `e${i}`), { poolSize: 3, advancing: 2 }, 1); // K042
  const c = drawCourts(d, courtPlan({ shiaijos: [1, 2], ko_shiaijos: [3] }));
  assert.deepEqual(c.pool, [1, 2, 1, 2]);
  assert.ok([...c.ko.values()].every((x) => x === 3));
  assert.equal(c.end.size, 0);
});

test('courts: finals / semifinals and finals at the end on the central courts', async () => {
  const { courtPlan } = await import('../src/lib/tournament/courts.js');
  const d = buildDraw(Array.from({ length: 12 }, (_, i) => `e${i}`), { poolSize: 3, advancing: 2 }, 1); // K042: 05, 06 semis, 07 final
  const cat = { shiaijos: [1, 2] };
  const finals = drawCourts(d, courtPlan(cat, { central_shiaijos: [4, 3], end_block: 'finals' }));
  assert.deepEqual([...finals.end], [7]);
  assert.equal(finals.ko.get(7), 3); // first central court (sorted)
  assert.equal(finals.ko.get(5), 1); // semis stay with the category (top half on the first court)
  assert.equal(finals.ko.get(6), 2);
  const sf = drawCourts(d, courtPlan(cat, { central_shiaijos: [3, 4], end_block: 'semis_finals' }));
  assert.deepEqual([...sf.end].sort(), [5, 6, 7]);
  assert.deepEqual([sf.ko.get(5), sf.ko.get(6), sf.ko.get(7)], [3, 4, 3]); // final is W05-W06 → 05 first
  const noCentral = drawCourts(d, courtPlan(cat, { central_shiaijos: [], end_block: 'finals' }));
  assert.equal(noCentral.ko.get(7), 1);
  assert.ok(noCentral.end.has(7));
  const planned = plannedFights(12, { poolSize: 3, advancing: 2 }, courtPlan(cat, { central_shiaijos: [3, 4], end_block: 'semis_finals' }));
  assert.equal(planned.filter((f) => f.end).length, 3);
});

// --- bracket editor ----------------------------------------------------------
import { parseSlotInput, swapSlots, setSlot, normalizeTemplate, checkTemplate, moveFight } from '../src/lib/tournament/bracketEdit.js';

test('bracket editor: typed slot codes', () => {
  assert.equal(parseSlotInput('P2.1'), '021');
  assert.equal(parseSlotInput(' p12.2 '), '122');
  assert.equal(parseSlotInput('#5'), '051');
  assert.equal(parseSlotInput('w3'), 'W03');
  assert.equal(parseSlotInput('P2.3'), null);
  assert.equal(parseSlotInput('L4'), null);
});

test('bracket editor: swap pool places keeps a valid template', () => {
  const t = tpl('K042');
  const s = swapSlots(t, { no: 1, side: 'white' }, { no: 2, side: 'white' }); // 022 <-> 042
  assert.equal(s[0].white, '042');
  assert.equal(s[1].white, '022');
  assert.equal(t[0].white, '022'); // not mutated
  assert.deepEqual(checkTemplate(s, 4, 2).errors, []);
});

test('bracket editor: same-half is a warning, a missing qualifier an error', () => {
  const t = tpl('K042');
  const sameHalf = swapSlots(t, { no: 1, side: 'white' }, { no: 3, side: 'red' }); // 022 <-> 012
  const r = checkTemplate(sameHalf, 4, 2);
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.length > 0);
  const broken = setSlot(t, { no: 1, side: 'red' }, '099');
  assert.ok(checkTemplate(broken, 4, 2).errors.some((e) => e.includes('011')));
});

test('bracket editor: setSlot with a code already in use swaps the two', () => {
  const t = tpl('K042');
  const s = setSlot(t, { no: 1, side: 'red' }, '031');
  assert.equal(s[0].red, '031');
  assert.equal(s[1].red, '011');
});

test('bracket editor: moving a preliminary fight renumbers when needed', () => {
  // K052: 04 = 031 vs W01, 06 = 032 vs W02. Move W01 next to pool 1 winner (03 red).
  const t = tpl('K052');
  const moved = swapSlots(t, { no: 4, side: 'white' }, { no: 3, side: 'white' }); // W01 <-> 021
  const n = normalizeTemplate(moved);
  assert.equal(n.error, null);
  assert.deepEqual(checkTemplate(n.template, 5, 2).errors, []);
  // a W ref pointing forward gets renumbered
  const forward = swapSlots(t, { no: 3, side: 'red' }, { no: 7, side: 'red' }); // 011 <-> W03 → match 3 takes W03 = itself
  assert.ok(normalizeTemplate(forward).error);
  const later = swapSlots(t, { no: 1, side: 'red' }, { no: 8, side: 'red' }); // 042 <-> W05: match 1 takes W05
  const r = normalizeTemplate(later);
  assert.equal(r.error, null);
  assert.ok(r.template.every((m) => [m.red, m.white].every((c) => !c.startsWith('W') || Number(c.slice(1)) < m.no)));
  assert.equal(r.template.length, 9);
});

test('bracket editor: untouched templates keep their numbering', () => {
  for (const code of ['K022', 'K042', 'K052', 'K082', 'K141']) {
    const t = tpl(code);
    assert.deepEqual(normalizeTemplate(t).template, t, code);
  }
});

// --- running fights ------------------------------------------------------------
import { canSosai } from '../src/lib/tournament/scoring.js';
import { fightRules, fightStatus, startSequence, startOutOfOrder, courtQueue, currentFight, koEntries, placesToCodes, phaseLabel, waitingForFighter } from '../src/lib/tournament/run.js';

test('scoring (FIK): 2nd hansoku = H for the opponent, the ▲ marks go; old stored I counts as H', () => {
  const r = boutResult(bout('', '', { wh: 2 }));
  assert.deepEqual(r.totals.red.ippons, ['H']);
  assert.equal(r.totals.white.shown, 0); // ▲ deleted once the point is given
  assert.equal(boutResult(bout('', '', { wh: 3 })).totals.white.shown, 1);
  assert.deepEqual(boutResult({ events: [{ side: 'red', type: 'I' }] }).totals.red.ippons, ['H']);
});

test('scoring (FIK Art. 7.4): hantei gives the winner one point, the points of the fight stay', () => {
  const h = boutResult({ events: [{ side: 'red', type: 'M' }, { side: 'white', type: 'K' }], decision: 'white' });
  assert.deepEqual([h.winner, h.redIppons, h.whiteIppons, h.by], ['white', 1, 2, 'hantei']);
  assert.deepEqual(h.totals.white.ippons, ['K', 'Ht']);
  const z = boutResult({ events: [], decision: 'red' });
  assert.deepEqual([z.winner, z.redIppons, z.whiteIppons], ['red', 1, 0]);
  assert.equal(boutResult({ events: [{ side: 'red', type: 'M' }], decision: 'white' }).winner, 'red'); // hantei only on a tie
  const ip = boutResult({ events: [], decision: 'white' }, { ipponShobu: true });
  assert.deepEqual([ip.whiteIppons, ip.redIppons], [1, 0]);
});

test('scoring (FIK Art. 32): fusen-gachi = two points for the winner, the loser keeps points; one point in encho', () => {
  const f = boutResult({ events: [], fusen: 'red' });
  assert.deepEqual([f.winner, f.redIppons, f.whiteIppons, f.by], ['red', 2, 0, 'fusen']);
  assert.deepEqual(f.totals.red.ippons, ['O', 'O']);
  // white scored, then could not go on (injury): red wins 2–1, white's point stays
  const inj = boutResult({ events: [{ side: 'white', type: 'M' }], fusen: 'red' });
  assert.deepEqual([inj.winner, inj.redIppons, inj.whiteIppons], ['red', 2, 1]);
  // red already had a point: one more to reach two
  assert.deepEqual(boutResult({ events: [{ side: 'red', type: 'K' }], fusen: 'red' }).totals.red.ippons, ['K', 'O']);
  // in encho (1–1): the winner gets one point → 2–1
  const e = boutResult({ events: [{ side: 'red', type: 'M' }, { side: 'white', type: 'D' }], fusen: 'white', encho: true });
  assert.deepEqual([e.winner, e.whiteIppons, e.redIppons], ['white', 2, 1]);
  assert.deepEqual([boutResult({ events: [], fusen: 'red', encho: true }).redIppons], [1]);
  assert.equal(boutResult({ events: [], fusen: 'white' }, { ipponShobu: true }).whiteIppons, 1);
});

test('scoring (FIK Art. 20.1): sosai at 1–1 cancels a 2nd hansoku of both, the ▲ marks stay', () => {
  const base = [{ side: 'red', type: 'M' }, { side: 'white', type: 'K' }, { side: 'red', type: 'hansoku' }, { side: 'white', type: 'hansoku' }];
  assert.equal(canSosai({ events: base }), true);
  assert.equal(canSosai({ events: base.slice(0, 3) }), false);
  assert.equal(canSosai({ events: base.slice(2) }), false); // 0–0: both get a point instead
  const r = boutResult({ events: [...base, { side: 'red', type: 'sosai' }] });
  assert.deepEqual([r.redIppons, r.whiteIppons, r.redHansoku, r.whiteHansoku, r.draw], [1, 1, 2, 2, true]);
  assert.deepEqual([r.totals.red.shown, r.totals.white.shown], [2, 2]);
  // the next single hansoku is the 3rd — no point; the 4th gives one
  const r3 = boutResult({ events: [...base, { side: 'red', type: 'sosai' }, { side: 'red', type: 'hansoku' }] });
  assert.deepEqual([r3.redIppons, r3.whiteIppons], [1, 1]);
  const r4 = boutResult({ events: [...base, { side: 'red', type: 'sosai' }, { side: 'red', type: 'hansoku' }, { side: 'red', type: 'hansoku' }] });
  assert.deepEqual([r4.winner, r4.whiteIppons], ['white', 2]);
});

test('fight status: two ippons end it, time-up tie → hikiwake (pool) or encho (KO), encho first point wins', () => {
  const cat = { pool_fight_seconds: 180, ko_fight_seconds: 180, pool_tie: 'hikiwake', ko_encho_seconds: 120, ko_hantei: true };
  const pool = fightRules(cat, 'pool');
  const ko = fightRules(cat, 'ko');
  assert.equal(fightStatus(bout('MK', ''), pool).next, 'finish');
  assert.equal(fightStatus(bout('M', ''), pool).next, null);
  assert.equal(fightStatus(bout('M', ''), pool, { timeUp: true }).next, 'finish');
  assert.equal(fightStatus(bout('', ''), pool, { timeUp: true }).next, 'hikiwake');
  assert.equal(fightStatus(bout('M', 'K'), ko, { timeUp: true }).next, 'encho');
  assert.equal(fightStatus(bout('M', 'KD'), ko, { encho: true }).next, 'finish');
  assert.equal(fightStatus(bout('', ''), ko, { encho: true, timeUp: true }).next, 'hantei');
  assert.equal(fightStatus(bout('', ''), { ...ko, hantei: false }, { encho: true, timeUp: true }).next, 'encho');
  assert.equal(fightStatus(bout('', '', { decision: 'red' }), ko, { encho: true, timeUp: true }).next, 'finish');
  assert.equal(fightStatus(bout('', 'M'), fightRules(cat, 'ipponshobu')).next, 'finish');
  assert.equal(fightRules({ ...cat, pool_tie: 'encho' }, 'pool').tie, 'encho');
});

test('court queue: start sequence, out-of-order start moves skipped fights below, current fight', () => {
  const cats = [{ id: 'a', sort_order: 0, ko_template: null }, { id: 'b', sort_order: 1, ko_template: null }];
  const f = (id, cat, q, extra = {}) => ({ id, category_id: cat, queue_order: q, shiaijo: 1, status: 'scheduled', red_entry_id: 'x', white_entry_id: 'y', ...extra });
  const fights = [f('b1', 'b', 1), f('a2', 'a', 2), f('a1', 'a', 1), f('a3', 'a', 3)];
  const seq = startSequence(fights, cats);
  assert.deepEqual(['a1', 'a2', 'a3', 'b1'].map((id) => seq.get(id)), [10, 20, 30, 40]);
  const started = fights.map((x) => ({ ...x, court_seq: seq.get(x.id) }));
  const queue = courtQueue(started, cats, 1);
  assert.deepEqual(queue.map((x) => x.id), ['a1', 'a2', 'a3', 'b1']);
  const moves = startOutOfOrder(queue, 'a3');
  assert.deepEqual(Object.fromEntries(moves), { a3: 10, a1: 20, a2: 30 });
  const done = queue.map((x) => (x.id === 'a1' ? { ...x, status: 'finished' } : x));
  assert.deepEqual(Object.fromEntries(startOutOfOrder(done, 'a3')), { a3: 20, a2: 30 });
  assert.equal(currentFight(done).id, 'a2');
  assert.equal(currentFight([{ ...done[1], white_entry_id: null }, done[2]]).id, 'a2'); // shows the next fight and waits, no skipping
});

test('KO entries: pool places and winners fill the bracket', () => {
  const ko = [
    { id: 'k1', ko_no: 1, red_code: '011', white_code: '022', status: 'finished', red_entry_id: 'A', white_entry_id: 'D', winner_entry_id: 'A' },
    { id: 'k2', ko_no: 2, red_code: '021', white_code: '012', status: 'scheduled', red_entry_id: null, white_entry_id: null },
    { id: 'k3', ko_no: 3, red_code: 'W01', white_code: 'W02', status: 'scheduled', red_entry_id: null, white_entry_id: null },
  ];
  const places = new Map([...placesToCodes(1, ['A', 'B', 'C'], 2), ...placesToCodes(2, ['E', 'D'], 2)]);
  assert.deepEqual(koEntries(ko, places), [
    { id: 'k2', red_entry_id: 'E', white_entry_id: 'B' },
    { id: 'k3', red_entry_id: 'A', white_entry_id: null },
  ]);
});

// --- eligibility ----------------------------------------------------------------
import { gradeRank, ineligibleReason, rulesText } from '../src/lib/tournament/eligibility.js';

test('eligibility: grades, gender, age by birth year', () => {
  assert.deepEqual(['3 kyu', '1 KYU', '2 dan', 'Mudan', '', 'x'].map(gradeRank), [-3, -1, 2, -7, null, null]);
  const danM = { gender: 'M', min_grade: 1 };
  const kyuW = { gender: 'F', max_grade: -1 };
  const juniorB = { max_age: 14 };
  const p = { gender: 'M', birth_year: 2013, grade_rank: -2 }; // 13 in 2026
  assert.equal(ineligibleReason(danM, p, 2026), 'from 1 dan');
  assert.equal(ineligibleReason(kyuW, p, 2026), 'women only');
  assert.equal(ineligibleReason(juniorB, p, 2026), null);
  assert.equal(ineligibleReason(juniorB, { ...p, birth_year: 2010 }, 2026), 'up to 14 years');
  assert.equal(ineligibleReason(juniorB, { ...p, birth_year: null }, 2026), 'birth year needed');
  assert.equal(ineligibleReason({}, {}, 2026), null);
  assert.equal(rulesText({ gender: 'M', min_age: 18, min_grade: 1 }), 'Men · 18+ y · 1 dan and up');
});

test('templates from the DP HKS 2026 bracket sheets: K132, K142, K161', () => {
  for (const [code, pools, adv, fights] of [['K132', 13, 2, 25], ['K142', 14, 2, 27], ['K161', 16, 1, 15]]) {
    const t = tpl(code);
    assert.equal(t.length, fights, code);
    assert.deepEqual(validateTemplate(t, pools, adv), [], code);
  }
  const d = buildDraw(Array.from({ length: 39 }, (_, i) => `e${i}`), { poolSize: 3, advancing: 2 }, 4);
  assert.equal(d.koCode, 'K132');
  assert.deepEqual(d.problems, []);
  const k16 = buildDraw(Array.from({ length: 16 }, (_, i) => `t${i}`), { poolSize: 1, advancing: 1 }, 4);
  assert.equal(k16.koCode, 'K161');
  assert.deepEqual(k16.problems, []);
});

// --- tournament search ------------------------------------------------------------
import { fold, matchesQuery } from '../src/lib/tournament/search.js';

test('tournament search: any criterion, every word, no diacritics', () => {
  const t = {
    name: 'Državno kendo prvenstvo HKS 2026', city: 'Rijeka', country: 'Croatia', venue: 'Dvorana Zamet',
    start_date: '2026-12-12', end_date: '2026-12-12',
    categories: [{ name: 'Dan Žene', kind: 'individual' }, { name: 'Team adults', kind: 'team' }],
  };
  assert.equal(fold('Žene Đurđevac'), 'zene durdevac');
  for (const q of ['rijeka', 'drzavno', 'RIJEKA 2026', 'december', 'dec', 'prosinac', '12.12.', 'zene', 'team', 'ekipno', 'zamet', 'signup open', '']) {
    assert.ok(matchesQuery(t, q, 'Signup open'), q);
  }
  for (const q of ['zagreb', 'rijeka 2025', 'kyu', 'finished']) {
    assert.ok(!matchesQuery(t, q, 'Signup open'), q);
  }
});

import { ruleAge, ageOn, teamProblems, teamMaxMembers } from '../src/lib/tournament/eligibility.js';
import { CATEGORY_TEMPLATES, categoryRow, categorySetup } from '../src/lib/tournament/categoryTemplates.js';

test('age: by birth year or exact age on the day', () => {
  assert.equal(ruleAge({ birth_year: 2012 }, 2026), 14);
  assert.equal(ruleAge({ birth_date: '2012-12-13' }, { date: '2026-12-12', basis: 'birth_year' }), 14);
  assert.equal(ruleAge({ birth_date: '2012-12-13' }, { date: '2026-12-12', basis: 'birth_date' }), 13);
  assert.equal(ageOn('2026-12-12', '2012-12-12'), 14);
  const juniorA = CATEGORY_TEMPLATES.find((c) => c.name === 'Junior A');
  assert.equal(ineligibleReason(juniorA, { birth_year: 2011 }, 2026), 'up to 14 years');
  assert.equal(ineligibleReason(juniorA, {}, { date: '2026-12-12', basis: 'birth_date' }), 'date of birth needed');
  assert.equal(ineligibleReason(juniorA, { birth_date: '2011-12-13' }, { date: '2026-12-12', basis: 'birth_date' }), null);
});

test('rules switched off do not limit; rules combine', () => {
  const open = categoryRow({ name: 'Open', kind: 'individual', pool_size: 3, advancing: 2 });
  assert.equal(ineligibleReason(open, {}, 2026), null);
  const danW = CATEGORY_TEMPLATES.find((c) => c.name === 'Dan W');
  assert.equal(ineligibleReason(danW, { gender: 'M', grade_rank: 3 }, 2026), 'men only'.replace('men', 'women'));
  assert.equal(ineligibleReason(danW, { gender: 'F', grade_rank: -1 }, 2026), 'from 1 dan');
  assert.equal(ineligibleReason(danW, { gender: 'F', grade_rank: 2 }, 2026), null);
});

test('teams: 3+1 / 5+2, one dojo, position rules', () => {
  assert.equal(teamMaxMembers(3), 4);
  assert.equal(teamMaxMembers(5), 7);
  const p = (last, birth_year, club = 'RIJEKA') => ({ last_name: last, first_name: '', birth_year, club });
  const cat = { kind: 'team', team_size: 3, max_age: 18, team_same_dojo: true,
    position_rules: [{ max_age: 14 }, {}, {}] };
  const team = { club: 'Rijeka' };
  assert.deepEqual(teamProblems(cat, team, [p('A', 2013), p('B', 2010), p('C', 2009)], 2026), []);
  assert.match(teamProblems(cat, team, [p('A', 2010), p('B', 2013), p('C', 2009)], 2026)[0], /as senpo: up to 14 years/);
  assert.match(teamProblems(cat, team, [p('A', 2013), p('B', 2010, 'ZAGREB')], 2026)[0], /one dojo/);
  assert.match(teamProblems(cat, team, [p('A', 2013), p('B', 2010), p('C', 2009), p('D', 2009), p('E', 2009)], 2026)[0], /at most 4/);
  assert.match(teamProblems(cat, team, [p('A', 2013), p('B', 2010), p('C', 2009), p('D', 2000)], 2026)[0], /up to 18/);
  assert.deepEqual(teamProblems({ ...cat, position_rules: null, team_same_dojo: false }, team, [p('A', 2010, 'X'), p('B', 2009)], 2026), []);
});

test('category copy keeps the setup only', () => {
  const c = categorySetup({ id: 'x', tournament_id: 'y', status: 'drawn', draw_seed: 5, shiaijos: [1], ...CATEGORY_TEMPLATES.find((t) => t.name === 'Team juniors') });
  assert.equal(c.id, undefined);
  assert.equal(c.draw_seed, undefined);
  assert.equal(c.shiaijos, undefined);
  assert.equal(c.max_age, 18);
  const row = categoryRow({ ...c, position_rules: [{ max_age: '14' }, {}, {}, {}] });
  assert.equal(row.position_rules.length, 3);
  assert.equal(row.position_rules[0].max_age, 14);
});

import { splitPools } from '../src/lib/tournament/pools.js';
import { thirdPlaceFight, getTemplate as getKo } from '../src/lib/tournament/ko.js';
import { fightSeconds, koRound, koRoundLabel } from '../src/lib/tournament/run.js';
import { boutResult as br, scoringOptions } from '../src/lib/tournament/scoring.js';
import { rankPool as rank } from '../src/lib/tournament/standings.js';

test('uneven pools: even split (3+2+2) or bigger pools (4+3)', () => {
  const ids = [1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(splitPools(ids, 3, 'even').map((p) => p.length), [3, 2, 2]);
  assert.deepEqual(splitPools(ids, 3, 'bigger').map((p) => p.length), [4, 3]);
  assert.deepEqual(splitPools([1, 2, 3, 4, 5, 6], 3, 'bigger').map((p) => p.length), [3, 3]);
  assert.deepEqual(splitPools([1, 2], 3, 'bigger').map((p) => p.length), [2]);
  assert.deepEqual(splitPools([1, 2, 3, 4, 5], 1, 'bigger').length, 5);
  const d = buildDraw(ids.map(String), { poolSize: 3, advancing: 2, split: 'bigger' }, 7);
  assert.equal(d.koCode, 'K022');
});

test('ippon-shobu: first point wins, fusen / hantei count one ippon', () => {
  const cat = { fight_system: 'ippon', pool_fight_seconds: 120, ko_fight_seconds: 180 };
  const rules = fightRules(cat, 'pool');
  const one = { events: [{ side: 'red', type: 'M' }] };
  assert.equal(fightStatus(one, rules, {}, scoringOptions(cat)).next, 'finish');
  assert.equal(fightStatus(one, fightRules({ ...cat, fight_system: 'sanbon' }, 'pool'), {}).next, null);
  assert.equal(br({ events: [], fusen: 'white' }, scoringOptions(cat)).whiteIppons, 1);
  assert.equal(br({ events: [], fusen: 'white' }, scoringOptions({})).whiteIppons, 2);
});

test('fight time per KO round, empty = KO time', () => {
  const t = getKo('K041'); // semis 1, 2 → final 3
  const c = { ko_template: t, pool_fight_seconds: 120, ko_fight_seconds: 180, sf_fight_seconds: 240, qf_fight_seconds: null, final_fight_seconds: 300 };
  assert.equal(koRound(c, 3), 1);
  assert.equal(fightSeconds(c, 'ko', koRound(c, 1)), 240);
  assert.equal(fightSeconds(c, 'ko', koRound(c, 3)), 300);
  assert.equal(fightSeconds(c, 'ko', 3), 180);
  assert.equal(fightSeconds(c, 'ko', true), 300);
  assert.equal(fightSeconds(c, 'pool'), 120);
  assert.equal(koRoundLabel(c, 4), '3rd place');
  assert.equal(koRound(c, 4), 2);
});

test('daihyosen tie rules are their own', () => {
  const r = fightRules({ ko_encho_seconds: 120, ko_hantei: true, daihyosen_encho_seconds: null, daihyosen_hantei: false }, 'daihyosen');
  assert.equal(r.enchoSeconds, null);
  assert.equal(r.hantei, false);
});

test('fight for 3rd place: semifinal losers, after the final, on its court', () => {
  const t = getKo('K041');
  const b = thirdPlaceFight(t);
  assert.deepEqual(b, { no: 4, red: 'L1', white: 'L2', third: true });
  const courts = drawCourts({ directKo: true, pools: [[1], [2], [3], [4]], koTemplate: t, thirdPlace: b }, [1, 2]);
  assert.equal(courts.ko.get(4), courts.ko.get(3));
  assert.equal(thirdPlaceFight(getKo('K021')), null); // 2 pools → straight final
  const fights = [
    { id: 'a', ko_no: 1, status: 'finished', red_entry_id: 'A', white_entry_id: 'B', winner_entry_id: 'A' },
    { id: 'b', ko_no: 2, status: 'finished', red_entry_id: 'C', white_entry_id: 'D', winner_entry_id: 'D' },
    { id: 'c', ko_no: 4, status: 'scheduled', red_code: 'L1', white_code: 'L2', red_entry_id: null, white_entry_id: null },
  ];
  assert.deepEqual(koEntries(fights, new Map()), [{ id: 'c', red_entry_id: 'B', white_entry_id: 'C' }]);
  assert.equal(plannedFights(4, { poolSize: 1, advancing: 1, thirdPlace: true }, [1]).length, 4);
  assert.equal(plannedFights(4, { poolSize: 1, advancing: 1 }, [1]).length, 3);
});

test('ranking criteria chosen by the organizer (head-to-head first)', () => {
  // A beat B, B beat C, C beat A; A scored most ippons
  const m = (red, white, side, n = 1) => ({ red, white, bout: { events: Array(n).fill({ side, type: 'M' }) } });
  const matches = [m('A', 'B', 'red', 2), m('B', 'C', 'red'), m('C', 'A', 'red')];
  const byIppons = rank({ members: ['A', 'B', 'C'], matches, expectedMatches: 3, advancing: 1 });
  assert.equal(byIppons.ranking[0], 'A');
  const byLoss = rank({ members: ['A', 'B', 'C'], matches, expectedMatches: 3, advancing: 1, criteria: ['wins', 'conceded'] });
  assert.equal(byLoss.status, 'ipponshobu'); // all 1 win; conceded A 1, C 1, B 2 → A and C tie for 1st
});

import { tournamentDays, daysValue, dayCount, clockAt, courtSchedule, overrunsDay, suggestLink, linkProblem, addDays } from '../src/lib/tournament/days.js';
import { planOrder } from '../src/lib/tournament/run.js';

test('tournament days: dates, times, fallback to start_time', () => {
  assert.equal(dayCount('2026-12-12', '2026-12-13'), 2);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  const t = { start_date: '2026-12-12', end_date: '2026-12-13', start_time: '09:00:00', days: null };
  assert.deepEqual(tournamentDays(t).map((d) => [d.date, d.start]), [['2026-12-12', '09:00'], ['2026-12-13', null]]);
  const d2 = tournamentDays({ ...t, days: [{ start: '09:00', end: '18:00' }, { start: '09:30', end: '16:00' }] });
  assert.equal(d2[1].start, '09:30');
  assert.deepEqual(daysValue('2026-12-12', '2026-12-14', [{ start: '09:00', end: '18:00' }]).length, 3);
  assert.equal(clockAt('09:00', 3600 + 300), '10:05');
  assert.equal(overrunsDay({ start: '09:00', end: '10:00' }, 3700), true);
});

test('fight plan per day: clock restarts, end block closes each day', () => {
  const cats = [{ id: 'a', sort_order: 0, day: 1 }, { id: 'b', sort_order: 1, day: 2 }];
  const fights = [
    { id: 'b1', category_id: 'b', shiaijo: 1, queue_order: 1 },
    { id: 'a1', category_id: 'a', shiaijo: 1, queue_order: 1 },
    { id: 'aF', category_id: 'a', shiaijo: 1, queue_order: 2, end_block: true },
    { id: 'a2', category_id: 'a', shiaijo: 2, queue_order: 3 },
    { id: 'a3', category_id: 'a', shiaijo: 2, queue_order: 4 },
  ];
  const q = new Map([[1, planOrder(fights.filter((f) => f.shiaijo === 1), cats)], [2, planOrder(fights.filter((f) => f.shiaijo === 2), cats)]]);
  assert.deepEqual(q.get(1).map((f) => f.id), ['a1', 'aF', 'b1']);
  const dayOf = (f) => cats.find((c) => c.id === f.category_id).day;
  const s = courtSchedule(q, dayOf, () => 100);
  const c1 = s.find((x) => x.court === 1);
  assert.deepEqual(c1.days.map((d) => d.list.map((x) => [x.f.id, x.start])), [[['a1', 0], ['aF', 200]], [['b1', 0]]]);
});

test('link name: suggestion and rules', () => {
  assert.equal(suggestLink('Državno kendo prvenstvo HKS 2026'), 'drzavno-kendo-prvenstvo-hks');
  assert.equal(linkProblem('ab'), 'at least 3 characters');
  assert.equal(linkProblem('-abc'), 'only small letters, digits and "-" (not at the start or end)');
  assert.equal(linkProblem('croatian-open'), null);
});

import { signupSettings, signupProblems, consentLetters, askedConsents } from '../src/lib/tournament/signup.js';

test('signup setup: defaults, required fields and consents', () => {
  const s0 = signupSettings({});
  assert.equal(s0.email, 'optional');
  assert.equal(askedConsents(s0).length, 0);
  const s = signupSettings({ signup_fields: { email: 'required', consents: { data_use: 'required', photos: 'ask' } } });
  assert.deepEqual(signupProblems(s, { last_name: 'A' }), ['email', 'consent: use of my data for the tournament']);
  assert.deepEqual(signupProblems(s, { last_name: 'A', email: 'a@b.hr', consents: { data_use: true } }), []);
  assert.equal(askedConsents(s).length, 2);
  assert.equal(consentLetters({ data_use: true, photos: false }), 'D ·');
});

test('no hantei in the final / semifinals + final: encho until the first point', () => {
  const c = { ko_template: getKo('K041'), ko_encho_seconds: 120, ko_hantei: true, no_hantei_from: 'final' };
  assert.deepEqual([fightRules(c, 'ko', 1).hantei, fightRules(c, 'ko', 1).enchoSeconds], [false, null]); // final
  assert.equal(fightRules(c, 'ko', 2).hantei, true); // semifinal keeps the KO setting
  const s = { ...c, no_hantei_from: 'semifinal' };
  assert.equal(fightRules(s, 'ko', koRound(s, 1)).hantei, false); // semifinal
  assert.equal(fightRules(s, 'ko', koRound(s, 4)).hantei, false); // fight for 3rd place counts as a semifinal
  assert.equal(fightRules(s, 'ko', 3).hantei, true); // quarterfinal
  assert.equal(fightRules({ ...c, no_hantei_from: null }, 'ko', 1).hantei, true);
  const st = fightStatus({ events: [] }, fightRules(c, 'ko', 1), { encho: true, timeUp: true });
  assert.equal(st.next, 'encho');
});

import { linkProblem as lp, publicPath, RESERVED_LINKS } from '../src/lib/tournament/days.js';

test('link without /t/: app pages are reserved', () => {
  assert.equal(lp('login'), 'used by the app itself');
  assert.equal(lp('tournaments'), 'used by the app itself');
  assert.equal(lp('croatian-open'), null);
  assert.equal(publicPath({ id: 'x', slug: 'croatian-open' }), '/croatian-open');
  assert.equal(publicPath({ id: 'x' }), '/t/x');
  assert.ok(RESERVED_LINKS.has('create-tournament'));
});

import { entriesOutsideRules } from '../src/lib/tournament/eligibility.js';

test('entries outside the rules after a rule change are listed, not removed', () => {
  const cat = { kind: 'individual', max_age: 14 };
  const entries = [
    { id: 1, competitor: { last_name: 'A', birth_year: 2013 } },
    { id: 2, competitor: { last_name: 'B', birth_year: 2010 } },
    { id: 3, competitor: { last_name: 'C' } },
  ];
  assert.deepEqual(entriesOutsideRules(cat, entries, 2026).map((x) => [x.entry.id, x.reason]), [[2, 'up to 14 years'], [3, 'birth year needed']]);
  assert.deepEqual(entriesOutsideRules({ kind: 'team', max_age: 14 }, entries, 2026), []);
});

import { courtSchedule as cs2, breakSeconds } from '../src/lib/tournament/days.js';

test('schedule: changeover between fights and breaks', () => {
  const fights = [1, 2, 3].map((n) => ({ id: `f${n}` }));
  const q = new Map([[1, fights]]);
  const plain = cs2(q, () => 1, () => 180, { changeover: 15 });
  assert.deepEqual(plain[0].days[0].list.map((x) => x.start), [0, 195, 390]);
  assert.equal(plain[0].days[0].total, 570);
  const day = { start: '09:00', breaks: [{ from: '09:05', to: '09:30' }] };
  assert.deepEqual(breakSeconds(day), [[300, 1800]]);
  const withBreak = cs2(q, () => 1, () => 180, { changeover: 15, breaksOf: () => breakSeconds(day) });
  // f1 0–180; f2 would start 195 and run into the 300 break → after it at 1800
  assert.deepEqual(withBreak[0].days[0].list.map((x) => x.start), [0, 1800, 1995]);
});

import { parseTime, parseDate, showDate, fmtDateTime } from '../src/lib/format.js';

test('European formats: 24-hour time and DD.MM.YYYY', () => {
  assert.equal(parseTime('930'), '09:30');
  assert.equal(parseTime('9'), '09:00');
  assert.equal(parseTime('18.05'), '18:05');
  assert.equal(parseTime('24:00'), null);
  assert.equal(parseTime('9pm'), null);
  assert.equal(parseDate('12.12.2026'), '2026-12-12');
  assert.equal(parseDate('1/2/26'), '2026-02-01');
  assert.equal(parseDate('31.02.2026'), null);
  assert.equal(showDate('2026-12-05'), '05.12.2026');
  assert.match(fmtDateTime('2026-12-12T18:00:00'), /18:00/);
  assert.doesNotMatch(fmtDateTime('2026-12-12T18:00:00'), /PM|AM/i);
});

import { RULE_FIELDS, FIGHT_FIELDS, copyFields } from '../src/lib/tournament/categoryTemplates.js';

test('"Same as" copies the fight settings, new categories inherit the rules', () => {
  const first = { name: 'Dan M', fight_system: 'ippon', ko_encho_seconds: 120, ko_hantei: true, ranking_criteria: ['wins', 'scored'], pool_fight_seconds: 240 };
  const fresh = { name: 'Dan W', fight_system: 'sanbon', pool_fight_seconds: 180 };
  const inherited = copyFields(fresh, first, RULE_FIELDS);
  assert.equal(inherited.name, 'Dan W');
  assert.equal(inherited.fight_system, 'ippon');
  assert.equal(inherited.pool_fight_seconds, 180); // times stay the template's
  const same = copyFields(fresh, first, FIGHT_FIELDS);
  assert.equal(same.pool_fight_seconds, 240);
  same.ranking_criteria.push('x');
  assert.equal(first.ranking_criteria.length, 2); // a copy, not shared
});

test('bracket editor: a preliminary fight can feed another fight', () => {
  // the old Excel K052 (frozen here: the editor mechanics, not the template): F-1 feeds F-4 (031 vs W01)
  const t = parseTemplate(['01 042 052', '02 041 051', '03 011 021', '04 031 W01', '05 012 022', '06 032 W02', '07 W03 W04', '08 W05 W06', '09 W07 W08']);
  const moved = normalizeTemplate(moveFight(t, 1, { no: 3, side: 'white' }));
  assert.equal(moved.error, null);
  const f3 = moved.template.find((m) => m.no === 3);
  const f4 = moved.template.find((m) => m.no === 4);
  assert.deepEqual([f3.red, f3.white], ['011', 'W01']);
  assert.deepEqual([f4.red, f4.white], ['031', '021']); // the displaced place takes the old spot
  assert.deepEqual(checkTemplate(moved.template, 5, 2).errors, []);
  // dropped on the fight head: the pool slot is taken (shiro first)
  const head = moveFight(t, 1, { no: 3, side: null });
  assert.equal(head.find((m) => m.no === 3).white, 'W01');
  // no-ops: onto itself, the final
  assert.equal(moveFight(t, 1, { no: 1, side: 'red' }), t);
  assert.equal(moveFight(t, 9, { no: 3, side: 'red' }), t);
  // onto its own path → a cycle, refused by normalize
  assert.ok(normalizeTemplate(moveFight(t, 4, { no: 1, side: 'red' })).error);
});

import { firstPointSide } from '../src/lib/tournament/scoring.js';
test('first point of a bout (circled on the court display)', () => {
  assert.equal(firstPointSide({ events: [] }), null);
  assert.equal(firstPointSide({ events: [{ side: 'red', type: 'hansoku' }, { side: 'white', type: 'K' }, { side: 'red', type: 'M' }] }), 'white');
  // 2nd hansoku of red = white's ippon, before any strike
  assert.equal(firstPointSide({ events: [{ side: 'red', type: 'hansoku' }, { side: 'red', type: 'hansoku' }, { side: 'red', type: 'M' }] }), 'white');
  assert.equal(firstPointSide({ events: [{ side: 'red', type: 'hansoku' }, { side: 'red', type: 'hansoku' }] }, { autoHansokuIppon: false }), null);
});

import { teamBoard } from '../src/lib/tournament/team.js';
test('team match board: lineups, current bout, totals', () => {
  const b = (id, position, status, extra = {}) => ({ id, position, status, red_competitor_id: 'r' + id, white_competitor_id: 'w' + id, decision: null, fusen: null, ...extra });
  const bouts = [b(1, 'senpo', 'finished'), b(2, 'chuken', 'finished'), b(3, 'taisho', 'running')];
  const events = [
    { bout_id: 1, side: 'red', type: 'M' },
    { bout_id: 3, side: 'white', type: 'K' },
  ];
  const t = teamBoard(3, bouts, events);
  assert.equal(t.ready, true);
  assert.deepEqual(t.rows.map((r) => r.position), ['senpo', 'chuken', 'taisho']);
  assert.equal(t.current, 'taisho');
  assert.equal(t.totals.redWins, 1); // chuken hikiwake, taisho still running
  assert.equal(t.totals.whiteWins, 0);
  assert.deepEqual([t.totals.redIppons, t.totals.whiteIppons], [1, 1]); // the running taisho's kote counts at once
  assert.equal(t.rows[1].result.draw, true);
  // lineup missing on one side → not ready; 5 positions + daihyosen
  const five = teamBoard(5, [b(1, 'senpo', 'scheduled', { white_competitor_id: null }), b(9, 'daihyosen', 'scheduled')], []);
  assert.equal(five.ready, false);
  assert.deepEqual(five.rows.map((r) => r.position), ['senpo', 'jiho', 'chuken', 'fukusho', 'taisho', 'daihyosen']);
});

import { defaultLineup, lineupProblems, boutRows, lineupOf, teamMatchStep, teamMatchSummary } from '../src/lib/tournament/team.js';
import { rankPool as rankPoolT } from '../src/lib/tournament/standings.js';
test('team lineups: default order, empty positions, bout rows', () => {
  const m = [{ competitor_id: 'c', sort_order: 3 }, { competitor_id: 'a', sort_order: 1 }, { competitor_id: 'b', sort_order: 2 }, { competitor_id: 'd', sort_order: 4 }];
  assert.deepEqual(defaultLineup(3, m), { senpo: 'a', chuken: 'b', taisho: 'c' });
  assert.deepEqual(defaultLineup(3, m, { senpo: 'd', chuken: null, taisho: 'a' }), { senpo: 'd', chuken: null, taisho: 'a' });
  assert.deepEqual(defaultLineup(3, m, { senpo: 'x', chuken: 'b', taisho: 'a' }), { senpo: 'a', chuken: 'b', taisho: 'c' }); // x left the team
  assert.deepEqual(lineupProblems(3, { senpo: 'a', chuken: null, taisho: 'c' }, ['a', 'b', 'c']), []);
  assert.equal(lineupProblems(3, { senpo: null, chuken: 'b', taisho: 'c' }).length, 1); // senpo may not be empty
  assert.equal(lineupProblems(3, { senpo: 'a', chuken: 'a', taisho: 'c' }).length, 1); // twice
  assert.deepEqual(lineupProblems(5, { senpo: 'a', jiho: null, chuken: 'b', fukusho: null, taisho: 'c' }), []);
  const rows = boutRows(3, { senpo: 'a', chuken: null, taisho: 'c' }, { senpo: 'x', chuken: 'y', taisho: 'z' });
  assert.deepEqual(rows.map((r) => [r.position, r.status, r.fusen]), [['senpo', 'scheduled', null], ['chuken', 'scheduled', null], ['taisho', 'scheduled', null]]);
  assert.deepEqual(lineupOf([{ position: 'senpo', red_competitor_id: 'a', white_competitor_id: 'x' }, { position: 'daihyosen', red_competitor_id: 'a' }], 'white'), { senpo: 'x' });
});

test('team match steps: lineup → bouts in order → finish or daihyosen', () => {
  const cat = { team_size: 3, pool_tie: 'hikiwake' };
  assert.equal(teamMatchStep(cat, 'pool', [], []).step, 'lineup');
  assert.equal(teamMatchStep(cat, 'ipponshobu', [], []).step, 'daihyosen'); // a pool ipponshobu between teams = one deciding bout
  const b = (id, position, status, extra = {}) => ({ id, position, status, decision: null, fusen: null, ...extra });
  let bouts = [b(1, 'senpo', 'finished'), b(2, 'chuken', 'scheduled'), b(3, 'taisho', 'scheduled')];
  assert.equal(teamMatchStep(cat, 'pool', bouts, []).bout.position, 'chuken');
  // 1 win each + a draw, ippons equal → pool: draw; KO: daihyosen
  bouts = [b(1, 'senpo', 'finished'), b(2, 'chuken', 'finished'), b(3, 'taisho', 'finished')];
  const ev = [{ bout_id: 1, side: 'red', type: 'M' }, { bout_id: 3, side: 'white', type: 'K' }];
  assert.deepEqual([teamMatchStep(cat, 'pool', bouts, ev).step, teamMatchStep(cat, 'pool', bouts, ev).winner], ['finish', null]);
  assert.equal(teamMatchStep(cat, 'ko', bouts, ev).step, 'daihyosen');
  assert.equal(teamMatchStep({ ...cat, pool_tie: 'encho' }, 'pool', bouts, ev).step, 'daihyosen');
  // daihyosen open, then decided
  const withD = [...bouts, b(4, 'daihyosen', 'scheduled')];
  assert.equal(teamMatchStep(cat, 'ko', withD, ev).bout.position, 'daihyosen');
  withD[3].status = 'finished';
  assert.deepEqual([teamMatchStep(cat, 'ko', withD, [...ev, { bout_id: 4, side: 'white', type: 'D' }]).step, teamMatchStep(cat, 'ko', withD, [...ev, { bout_id: 4, side: 'white', type: 'D' }]).winner], ['finish', 'white']);
  // more bout wins wins
  assert.equal(teamMatchStep(cat, 'pool', bouts, [...ev, { bout_id: 2, side: 'red', type: 'D' }]).winner, 'red');
});

test('team pool ranking uses team match results', () => {
  const sum = teamMatchSummary({ fusen: null }, 3, [{ id: 1, position: 'senpo' }, { id: 2, position: 'chuken' }, { id: 3, position: 'taisho' }],
    [{ bout_id: 1, side: 'red', type: 'M' }, { bout_id: 2, side: 'red', type: 'K' }, { bout_id: 3, side: 'white', type: 'M' }, { bout_id: 3, side: 'white', type: 'K' }, { bout_id: 3, side: 'white', type: 'D' }]);
  assert.deepEqual(sum, { winner: 'red', redIppons: 2, whiteIppons: 3 }); // red: 2 bout wins beats 3 ippons
  assert.deepEqual(teamMatchSummary({ fusen: 'white' }, 5, [], []), { winner: 'white', redIppons: 0, whiteIppons: 10 });
  const res = rankPoolT({ members: ['A', 'B'], matches: [{ red: 'A', white: 'B', result: { ...sum, draw: false } }], expectedMatches: 1, advancing: 1 });
  assert.deepEqual(res.ranking, ['A', 'B']);
});

test('short team: the proposed lineup leaves only allowed positions empty', () => {
  const m = (n) => Array.from({ length: n }, (_, i) => ({ competitor_id: `m${i + 1}`, sort_order: i + 1 }));
  assert.deepEqual(defaultLineup(5, m(4)), { senpo: 'm1', jiho: 'm2', chuken: 'm3', fukusho: null, taisho: 'm4' });
  assert.deepEqual(defaultLineup(5, m(3)), { senpo: 'm1', jiho: null, chuken: 'm2', fukusho: null, taisho: 'm3' });
  assert.deepEqual(defaultLineup(3, m(2)), { senpo: 'm1', chuken: null, taisho: 'm2' });
  assert.deepEqual(lineupProblems(5, defaultLineup(5, m(4))), []);
});

import { tournamentPhase, phaseSteps, createSteps, currentStep } from '../src/lib/tournament/guide.js';
test('setup guide: phase of the tournament timeline', () => {
  const now = new Date('2027-03-01T10:00:00Z');
  const base = { name: 'Open', start_date: '2027-03-20', end_date: '2027-03-21', venue: 'Hall', is_public: true, status: 'registration', registration_open: true };
  const cat = (status) => ({ status });
  assert.equal(tournamentPhase(null), 'setup');
  assert.equal(tournamentPhase({ ...base, is_public: false }, { categories: [cat('registration')], now }), 'setup');
  assert.equal(tournamentPhase(base, { categories: [], now }), 'setup'); // no categories
  assert.equal(tournamentPhase(base, { categories: [cat('registration')], now }), 'signup');
  assert.equal(tournamentPhase({ ...base, registration_deadline: '2027-02-28T00:00:00Z' }, { categories: [cat('registration')], now }), 'draw');
  assert.equal(tournamentPhase({ ...base, registration_open: false }, { categories: [cat('pools'), cat('cancelled')], entries: { total: 10, present: 4 }, now }), 'register');
  assert.equal(tournamentPhase({ ...base, registration_open: false }, { categories: [cat('pools')], entries: { total: 10, present: 10 }, now }), 'start');
  assert.equal(tournamentPhase({ ...base, status: 'running' }, { fights: { total: 5, finished: 2 }, now }), 'live');
  assert.equal(tournamentPhase({ ...base, status: 'running' }, { fights: { total: 5, finished: 5 }, now }), 'finished');
  assert.equal(tournamentPhase({ ...base, status: 'running', end_date: '2027-02-01' }, { fights: { total: 5, finished: 5 }, now }), 'past');
});

test('setup guide: steps and the current hint', () => {
  const create = createSteps({ name: 'Open', start_date: '', venue: '' }, []);
  assert.deepEqual(create.map((s) => s.done), [true, false, false, false, false, false, false, false]);
  assert.equal(currentStep(create).key, 'dates');
  // typing in a field keeps the hint there; fields with a default count once visited
  const typing = createSteps({ name: 'Open' }, [], { inside: (a) => a === 'g-name', left: () => false });
  assert.equal(currentStep(typing).key, 'name');
  const visited = createSteps({ name: 'Open', start_date: '2027-03-20', venue: 'Hall' }, [],
    { inside: () => false, left: (a) => ['g-link', 'g-courts'].includes(a) });
  assert.equal(currentStep(visited).key, 'days'); // "Use a schedule?" not answered yet
  const noSchedule = createSteps({ name: 'Open', start_date: '2027-03-20', use_schedule: false }, [], { inside: () => false, left: () => false });
  assert.equal(currentStep(noSchedule).key, 'venue');
  // categories: the one being edited gets its own steps (name, who can enter, fights)
  const cats = [{ _key: 'a', name: 'Junior A', kind: 'individual' }, { _key: 'b', name: 'Kyu M', kind: 'individual' }];
  const left = new Set(['g-name', 'g-dates', 'g-venue', 'g-link', 'g-courts', 'g-days', 'g-signup-rules', 'g-cat-a-name', 'g-cat-a-who']);
  const withCats = createSteps({ name: 'Open', start_date: '2027-03-20', use_schedule: true, custom_link: false, venue: 'Hall' }, cats,
    { inside: (a) => a === 'g-cat-a' || a === 'g-cat-a-fights', left: (a) => left.has(a) });
  assert.equal(currentStep(withCats).key, 'cat-fights-a');
  assert.match(currentStep(withCats).hint, /^Junior A — type of tournament/);
  left.add('g-cat-a-fights');
  const next = createSteps({ name: 'Open', start_date: '2027-03-20', use_schedule: true, custom_link: false, venue: 'Hall' }, cats, { inside: () => false, left: (a) => left.has(a) });
  assert.equal(currentStep(next).key, 'cat-name-b');
  const t = { name: 'Open', start_date: '2027-03-20', venue: 'Hall', days: [{ start: null }], is_public: false };
  const setup = phaseSteps('setup', t, { categories: [{ status: 'registration' }] });
  assert.equal(currentStep(setup).key, 'times');
  const draw = phaseSteps('draw', { ...t, registration_open: false }, { categories: [{ status: 'pools', shiaijos: [1] }, { status: 'registration', shiaijos: [] }] });
  assert.equal(currentStep(draw).key, 'draw');
  assert.match(currentStep(draw).hint, /1 \/ 2 drawn/);
  const reg = phaseSteps('register', t, { entries: { total: 8, present: 5 } });
  assert.match(currentStep(reg).hint, /5 \/ 8/);
});

test('phase label: pool number, ipponshobu, KO round; waiting for a fighter', () => {
  const cat = { ko_template: [{ no: 1, red: '011', white: '022' }, { no: 2, red: '021', white: '012' }, { no: 3, red: 'W1', white: 'W2' }] };
  assert.equal(phaseLabel(cat, { phase: 'pool', label: 'F-P2.3' }), 'Pool 2');
  assert.equal(phaseLabel(cat, { phase: 'ipponshobu', label: 'F-P1.D' }), 'Pool 1 · Ipponshobu');
  assert.equal(phaseLabel(cat, { phase: 'ko', ko_no: 3, label: 'F-3' }), 'Final');
  assert.equal(waitingForFighter({ status: 'scheduled', red_entry_id: 'a', white_entry_id: null }), true);
  assert.equal(waitingForFighter({ status: 'scheduled', red_entry_id: 'a', white_entry_id: 'b' }), false);
});

import { emptyWinner } from '../src/lib/tournament/team.js';
test('empty position: fusen only when the table confirms the no-show', () => {
  assert.equal(emptyWinner({ position: 'chuken', red_competitor_id: null, white_competitor_id: 'y' }), 'white');
  assert.equal(emptyWinner({ position: 'chuken', red_competitor_id: 'a', white_competitor_id: null }), 'red');
  assert.equal(emptyWinner({ position: 'chuken', red_competitor_id: null, white_competitor_id: null }), 'none');
  assert.equal(emptyWinner({ position: 'senpo', red_competitor_id: 'a', white_competitor_id: 'x' }), null);
});
