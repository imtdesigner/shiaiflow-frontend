// Draw for one category: shuffle → pools → pool matches → KO template.
// Pure function; the page saves the result to the database.

import { seededRandom, shuffle, splitPools, poolMatches, systemCode } from './pools.js';
import { getTemplate, validateTemplate, poolCode, matchRounds, isWinnerRef } from './ko.js';
import { seedPools } from './koRules.js';
import { analyzePlacement, entryMeta, placeEntries } from './placement.js';

/**
 * Draw: even pools; with clubs/tiers known, tiers 1–3 are kept apart along the KO
 * bracket and same-club entries are spread (placement.js), otherwise random.
 * @param {Array<string | { id, club?, tier? }>} entries checked-in entries
 * @param {{ poolSize: number, advancing: number }} settings
 * @param {number} seed reproducible random seed
 * @returns {{
 *   seed, pools: string[][], poolMatches: object[], koCode: string|null,
 *   koTemplate: object[]|null, problems: string[], directKo: boolean
 * }}
 */
export function buildDraw(entries, settings, seed) {
  const meta = entryMeta(entries);
  const ids = meta.map((m) => m.id);
  const split = splitPools(ids, settings.poolSize, settings.split).map((p) => p.length);
  const directKo = settings.poolSize === 1;
  const adv = directKo ? 1 : settings.advancing;
  const code = adv > 0 && split.length * adv >= 2 ? systemCode(split.length, adv) : null;
  const template = code ? (settings.custom?.code === code ? settings.custom.template : getTemplate(code)) : null;
  const sizes = directKo ? split : sizesForKo(split, template);
  const pools = meta.some((m) => m.club || m.tier)
    ? placeEntries(meta, sizes, template, directKo, seed)
    : chunk(shuffle(ids, seededRandom(seed)), sizes);
  return drawFromPools(pools, settings, seed, meta);
}

const chunk = (ids, sizes) => {
  let at = 0;
  return sizes.map((n) => { const p = ids.slice(at, at + n); at += n; return p; });
};

/**
 * Uneven pools (owner, 2026-11-26): the smaller pools are the ones whose
 * qualifiers play the preliminary KO fights — they had fewer pool fights.
 * Pools ranked by how many of their qualifiers enter in the preliminary round,
 * then non-seed pools first, then the higher pool number; the smallest sizes
 * go to the first of them. Without preliminary fights: bigger pools first.
 */
/** Qualifiers per pool index that play the preliminary fights, or null when the bracket has none. */
function prelimCounts(template) {
  if (!template?.length) return null;
  const rounds = matchRounds(template);
  const deepest = Math.max(...rounds.values());
  const entering = new Set();
  for (const m of template) for (const c of [m.red, m.white]) if (!isWinnerRef(c)) entering.add(rounds.get(m.no));
  if (entering.size < 2) return null;
  const inPrelims = new Map();
  for (const m of template) {
    if (rounds.get(m.no) !== deepest) continue;
    for (const c of [m.red, m.white]) {
      if (isWinnerRef(c)) continue;
      const pool = Number(c.slice(0, 2)) - 1;
      inPrelims.set(pool, (inPrelims.get(pool) ?? 0) + 1);
    }
  }
  return inPrelims;
}

/** Pool indices, the pool that should be smallest first (see sizesForKo). */
function smallFirst(poolCount, inPrelims) {
  const seeds = new Set(seedPools(poolCount).map((p) => p - 1));
  return [...Array(poolCount).keys()].sort((a, b) => (inPrelims.get(b) ?? 0) - (inPrelims.get(a) ?? 0)
    || Number(seeds.has(a)) - Number(seeds.has(b)) || b - a);
}

/**
 * After the draw (Adjust the draw): which of the short pools a late entry
 * should fill — the one whose qualifiers play the fewest preliminary fights,
 * so the smaller pools stay those that feed the preliminaries. Pool index, or
 * null when it makes no difference.
 */
export function shortPoolToFill(shortPools, poolCount, template) {
  const inPrelims = prelimCounts(template);
  if (!inPrelims || shortPools.length < 2) return null;
  const order = smallFirst(poolCount, inPrelims).filter((i) => shortPools.includes(i));
  const first = order[order.length - 1];
  // no advice when every short pool counts the same
  return order.every((i) => (inPrelims.get(i) ?? 0) === (inPrelims.get(first) ?? 0)) ? null : first;
}

export function sizesForKo(sizes, template) {
  if (new Set(sizes).size < 2) return sizes;
  const inPrelims = prelimCounts(template);
  if (!inPrelims) return sizes;
  const order = smallFirst(sizes.length, inPrelims);
  const ascending = [...sizes].sort((a, b) => a - b);
  const out = [...sizes];
  order.forEach((pool, k) => { out[pool] = ascending[k]; });
  return out;
}

/**
 * Pool matches, KO template, problems (block saving) and placement warnings
 * (seeds/clubs, informative) for given pools — used for the random
 * draw and again after the organizer edits the pools by hand (seed = null).
 */
export function drawFromPools(pools, { poolSize, advancing, custom = null }, seed = null, meta = null) {
  const problems = [];
  const directKo = poolSize === 1;
  const count = pools.reduce((n, p) => n + p.length, 0);

  if (count < 2) problems.push('A draw needs at least 2 entries.');
  pools.forEach((p, i) => {
    if (p.length === 0) problems.push(`Pool ${i + 1} is empty.`);
    else if (!directKo && p.length === 1 && pools.length > 1) {
      problems.push(`Pool ${i + 1} has only one competitor — change the pool size.`);
    } else if (!directKo && p.length > MAX_POOL) {
      problems.push(`Pool ${i + 1} has more than ${MAX_POOL} competitors.`);
    }
  });
  if (!directKo && advancing > 0 && pools.some((p) => p.length > 0 && p.length < advancing)) {
    problems.push(`A pool has fewer than ${advancing} competitors to advance.`);
  }

  // 3 entries (owner, 2026-12-05, Split): one pool, then round robin only or a final of its top two (K012)
  const koNotPossible = count === SMALL_NO_KO && !(pools.length === 1 && (advancing === 0 || advancing === 2));
  if (koNotPossible) {
    problems.push('No KO with 3 entries: round robin, move them to a stronger category, or cancel the category.');
  }

  const matches = directKo ? [] : pools.flatMap((members, i) => (
    members.length <= MAX_POOL ? poolMatches(members, i + 1) : []
  ));

  let koCode = null;
  let koTemplate = null;
  const adv = directKo ? 1 : advancing;
  if (!koNotPossible && adv > 0 && pools.length * adv >= 2) {
    koCode = systemCode(pools.length, adv);
    // a template edited in the bracket editor wins when it fits this draw
    koTemplate = custom?.code === koCode ? custom.template : getTemplate(koCode);
    if (!koTemplate) {
      problems.push(`KO system ${koCode} is not in the library — add it or change the pool size.`);
    } else {
      problems.push(...validateTemplate(koTemplate, pools.length, adv).map((p) => `${koCode}: ${p}`));
    }
  }

  const warnings = meta ? analyzePlacement(pools, meta, koTemplate, directKo) : [];
  return {
    seed, pools, poolMatches: matches, koCode, koTemplate, problems, warnings, directKo, meta,
  };
}

/** Swap two entries between (or within) pools; returns new pools. */
export function swapEntries(pools, a, b) {
  const next = pools.map((p) => [...p]);
  const find = (id) => {
    const pi = next.findIndex((p) => p.includes(id));
    return [pi, pi < 0 ? -1 : next[pi].indexOf(id)];
  };
  const [pa, ia] = find(a);
  const [pb, ib] = find(b);
  if (pa < 0 || pb < 0) return pools;
  [next[pa][ia], next[pb][ib]] = [next[pb][ib], next[pa][ia]];
  return next;
}

/** Move an entry to the end of another pool; returns new pools. */
export function moveEntry(pools, id, toPool) {
  if (!pools[toPool] || !pools.some((p) => p.includes(id))) return pools;
  const next = pools.map((p) => p.filter((x) => x !== id));
  next[toPool].push(id);
  return next;
}

const MAX_POOL = 8;

/**
 * After the draw (owner, 2026-11-30): a pool left short by no-shows is removed
 * and its remaining competitors go into other pools; the category is then
 * rebuilt from these pools (fewer pools → the KO system follows), not drawn again.
 * defaultTargets: each member to the smallest other pool, one by one.
 */
export function removePoolTargets(pools, index) {
  const sizes = pools.map((p) => p.length);
  const out = {};
  for (const id of pools[index] ?? []) {
    let best = -1;
    sizes.forEach((n, i) => { if (i !== index && (best < 0 || n < sizes[best])) best = i; });
    if (best < 0) break;
    out[id] = best;
    sizes[best] += 1;
  }
  return out;
}

/** Pools without pool `index`; its members are added to the pools in `targets` (entry id → pool index). */
export function removePool(pools, index, targets) {
  const next = pools.map((p) => [...p]);
  for (const id of pools[index] ?? []) {
    const to = targets[id];
    if (to == null || to === index || !next[to]) throw new Error('Pick a pool for every competitor of the removed pool.');
    next[to].push(id);
  }
  return next.filter((_, i) => i !== index);
}

// Small categories (owner's rule, 2026-11-07):
//   3 entries → no KO possible: round robin, move everyone to a stronger
//               category, or cancel the category;
//   4 entries → round robin or direct KO.
const SMALL_NO_KO = 3;

/**
 * Draw formats allowed for a small category, as category settings,
 * or null when the normal pool/KO settings apply.
 * @returns {null | Array<{ key: 'roundRobin'|'directKo', poolSize: number, advancing: number }>}
 */
export function smallCategoryFormats(count) {
  const roundRobin = { key: 'roundRobin', poolSize: count, advancing: 0 };
  if (count === 3) return [roundRobin, { key: 'roundRobinFinal', poolSize: count, advancing: 2 }];
  if (count === 4) return [roundRobin, { key: 'directKo', poolSize: 1, advancing: 1 }];
  return null;
}

/**
 * Pool code → entry for a direct KO (pool size 1): pool N's only member is "0N1".
 */
export function directKoQualifiers(pools) {
  return Object.fromEntries(pools.map((p, i) => [poolCode(i + 1, 1), p[0]]));
}

/** New random seed (32-bit). */
export function newSeed() {
  return Math.floor(Math.random() * 2 ** 31);
}
