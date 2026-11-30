import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawFromPools, removePool, removePoolTargets } from '../src/lib/tournament/draw.js';

// Open Dan Men case: 9 pools (8×3 + 1×2), two no-shows in different pools → three pools of 2
const pools = [
  ['a1', 'a2', 'a3'], ['b1', 'b2'], ['c1', 'c2', 'c3'], ['d1', 'd2', 'd3'], ['e1', 'e2', 'e3'],
  ['f1', 'f2', 'f3'], ['g1', 'g2'], ['h1', 'h2', 'h3'], ['i1', 'i2'],
];

test('members of a removed pool go to the smallest other pools', () => {
  const t = removePoolTargets(pools, 8);
  assert.deepEqual(t, { i1: 1, i2: 6 });
  const next = removePool(pools, 8, t);
  assert.equal(next.length, 8);
  assert.ok(next.every((p) => p.length === 3));
});

test('fewer pools → the KO system follows (K092 → K082)', () => {
  assert.equal(drawFromPools(pools, { poolSize: 3, advancing: 2 }).koCode, 'K092');
  const d = drawFromPools(removePool(pools, 8, removePoolTargets(pools, 8)), { poolSize: 3, advancing: 2 });
  assert.equal(d.koCode, 'K082');
  assert.deepEqual(d.problems, []);
  assert.equal(d.poolMatches.length, 8 * 3);
});

test('a pool of one can be removed too', () => {
  const p = [['a', 'b', 'c'], ['d'], ['e', 'f']];
  assert.deepEqual(removePool(p, 1, removePoolTargets(p, 1)), [['a', 'b', 'c'], ['e', 'f', 'd']]);
});

test('every member needs a target', () => {
  assert.throws(() => removePool(pools, 8, { i1: 1 }));
  assert.throws(() => removePool(pools, 8, { i1: 8, i2: 1 }));
});

test('a new pool from walk-ins: 9 → 10 pools, K092 → K102', () => {
  const d = drawFromPools([...pools, ['w1', 'w2', 'w3']], { poolSize: 3, advancing: 2 });
  assert.equal(d.koCode, 'K102');
  assert.deepEqual(d.problems, []);
});
