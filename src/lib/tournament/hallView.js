// Hall screen (owner, 2026-12-02): one big monitor for the whole hall — both
// shiaijos, the category being fought (its pools) and its KO bracket.
import { isWinnerRef, matchRounds, winnerRefNo } from './ko.js';

/** Smallest row (one fight box) in px before the bracket switches to halves. */
export const HALL_MIN_ROW = 110;
/** Narrowest column in px; decides how many rounds fit side by side. */
export const HALL_MIN_COL = 330;

/**
 * Which part of a KO bracket the hall shows: rounds `active` (the earliest
 * round with a fight not finished; matchRounds counts 1 = final) down to `low`
 * (as many next rounds as fit, at most 4 columns), and `groups` = lists of the
 * fights in the `low` column to draw — one group, or two halves that take turns
 * when the rows would be smaller than HALL_MIN_ROW.
 * koFights: Map(ko_no → fight with status).
 */
export function hallWindow(template, koFights, { w, h }) {
  const rounds = matchRounds(template);
  const byNo = new Map(template.map((m) => [m.no, m]));
  const maxRound = Math.max(...rounds.values());
  const open = template.filter((m) => rounds.has(m.no) && koFights.get(m.no)?.status !== 'finished');
  const active = open.length ? Math.max(...open.map((m) => rounds.get(m.no))) : Math.min(maxRound, 2);
  const maxCols = Math.max(1, Math.min(4, Math.floor(w / HALL_MIN_COL)));
  let low = Math.max(1, active - maxCols + 1);

  const kids = (no) => {
    const m = byNo.get(no);
    return [m.red, m.white].filter(isWinnerRef).map(winnerRefNo).filter((k) => byNo.has(k));
  };
  const rootsAt = (r) => {
    const out = [];
    const walk = (no) => {
      if (rounds.get(no) === r) { out.push(no); return; }
      if (rounds.get(no) < r) kids(no).forEach(walk);
    };
    walk(template[template.length - 1].no);
    return out;
  };
  const rowsOf = (no) => {
    const vis = kids(no).filter((k) => rounds.get(k) <= active);
    return vis.length ? vis.reduce((a, k) => a + rowsOf(k), 0) : 1;
  };

  let roots = rootsAt(low);
  const rows = roots.reduce((a, no) => a + rowsOf(no), 0);
  if (h / rows >= HALL_MIN_ROW) return { low, active, groups: [roots] };
  // too small: two halves; a single final first gives up its column
  if (roots.length === 1 && low < active) { low += 1; roots = rootsAt(low); }
  if (roots.length < 2) return { low, active, groups: [roots] };
  const mid = Math.ceil(roots.length / 2);
  return { low, active, groups: [roots.slice(0, mid), roots.slice(mid)] };
}

/**
 * The category the hall shows: the one most shiaijos are fighting now (or
 * have next), else the one coming next, else the one going on elsewhere,
 * else the last one fought, else the first drawn.
 * views: courtView results of every shiaijo.
 */
export function hallCategory(views, fights, drawn) {
  const ids = new Set(drawn.map((c) => c.id));
  const order = new Map(drawn.map((c, i) => [c.id, i]));
  const pick = (list) => {
    const count = new Map();
    for (const id of list) if (id && ids.has(id)) count.set(id, (count.get(id) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => (b[1] - a[1]) || (order.get(a[0]) - order.get(b[0])))[0]?.[0] ?? null;
  };
  const running = pick(fights.filter((f) => f.status === 'running').map((f) => f.category_id));
  return running
    ?? pick(views.map((v) => v.current?.category_id))
    ?? pick(views.map((v) => v.elsewhere?.category))
    ?? pick(views.map((v) => v.waiting))
    ?? fights.filter((f) => f.finished_at && ids.has(f.category_id))
      .sort((a, b) => String(a.finished_at).localeCompare(String(b.finished_at))).at(-1)?.category_id
    ?? drawn[0]?.id ?? null;
}
