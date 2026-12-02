import test from 'node:test';
import assert from 'node:assert/strict';
import { getTemplate, matchRounds } from '../src/lib/tournament/ko.js';
import { hallCategory, hallWindow } from '../src/lib/tournament/hallView.js';

const done = (...nos) => new Map(nos.map((no) => [no, { status: 'finished' }]));
const TV = { w: 1100, h: 560 }; // bracket area on a 1920×1080 hall screen

test('Open Dan Men K092 at the start: preliminaries + 1/8 + 1/4, two halves', () => {
  const t = getTemplate('K092');
  const r = matchRounds(t);
  const w = hallWindow(t, new Map(), TV);
  assert.equal(w.active, Math.max(...r.values()));
  assert.equal(w.active - w.low + 1, 3);
  assert.equal(w.groups.length, 2);
  // every fight of the low column is drawn once
  assert.equal(w.groups.flat().length, t.filter((m) => r.get(m.no) === w.low).length);
});

test('K092: preliminaries done → 1/8 is the first column', () => {
  const t = getTemplate('K092');
  const r = matchRounds(t);
  const prelim = t.filter((m) => r.get(m.no) === 5).map((m) => m.no);
  const w = hallWindow(t, done(...prelim), TV);
  assert.equal(w.active, 4);
});

test('Team K161, 1/8 + 1/4 done: semifinals and final, one page', () => {
  const t = getTemplate('K161');
  const r = matchRounds(t);
  const finished = t.filter((m) => r.get(m.no) >= 3).map((m) => m.no);
  const w = hallWindow(t, done(...finished), TV);
  assert.deepEqual([w.active, w.low], [2, 1]);
  assert.equal(w.groups.length, 1);
});

test('small bracket (4 places) fits at once: semifinals + final', () => {
  const t = getTemplate('K022');
  const w = hallWindow(t, new Map(), TV);
  assert.deepEqual([w.active, w.low, w.groups.length], [2, 1, 1]);
});

test('everything finished: semifinals + final stay on', () => {
  const t = getTemplate('K042');
  const w = hallWindow(t, done(...t.map((m) => m.no)), TV);
  assert.deepEqual([w.active, w.low], [2, 1]);
});

test('hallCategory: running fights decide, then what the courts have next', () => {
  const drawn = [{ id: 'A' }, { id: 'B' }];
  const fights = [{ id: 1, category_id: 'B', status: 'running' }];
  assert.equal(hallCategory([{ current: { category_id: 'A' } }], fights, drawn), 'B');
  assert.equal(hallCategory([{ current: null, waiting: 'B' }, { current: { category_id: 'A' } }], [], drawn), 'A');
  assert.equal(hallCategory([{ current: null, waiting: 'B' }], [], drawn), 'B');
  assert.equal(hallCategory([{ current: null }], [{ category_id: 'A', finished_at: '2026-12-05T10:00' }], drawn), 'A');
});
