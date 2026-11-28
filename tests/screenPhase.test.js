import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allFightsDone, clock, screenPhase, warmupLeft } from '../src/lib/tournament/screenPhase.js';

test('court screen phase: default before the start, fights while running, manager phase wins', () => {
  assert.equal(screenPhase({ status: 'registration', screen_phase: null }), 'registration');
  assert.equal(screenPhase({ status: 'draft' }), 'registration');
  assert.equal(screenPhase({ status: 'running', screen_phase: null }), null);
  assert.equal(screenPhase({ status: 'running', screen_phase: 'break' }), 'break');
  assert.equal(screenPhase({ status: 'registration', screen_phase: 'opening' }), 'opening');
  assert.equal(screenPhase(null), null);
});

test('end warmup counts 2 minutes down and stops at 0', () => {
  const t0 = 1_000_000;
  assert.equal(warmupLeft(t0, t0), 120);
  assert.equal(warmupLeft(t0, t0 + 500), 120);
  assert.equal(warmupLeft(t0, t0 + 61_000), 59);
  assert.equal(warmupLeft(t0, t0 + 200_000), 0);
  assert.equal(warmupLeft(t0, t0 - 5000), 120); // device clock behind the server
  assert.equal(warmupLeft(NaN, t0), 120);
  assert.equal(clock(120), '2:00');
  assert.equal(clock(65), '1:05');
});

test('all fights done', () => {
  assert.equal(allFightsDone([]), false);
  assert.equal(allFightsDone([{ status: 'finished' }, { status: 'cancelled' }]), true);
  assert.equal(allFightsDone([{ status: 'finished' }, { status: 'running' }]), false);
});
