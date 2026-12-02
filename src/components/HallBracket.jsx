import { useEffect, useState } from 'react';
import { isWinnerRef, matchRounds, roundShort, slotLabel, winnerRefNo } from '../lib/tournament/ko.js';
import { fightMarks } from '../lib/tournament/poolView.js';
import { hallWindow } from '../lib/tournament/hallView.js';

/**
 * KO bracket for the hall screen (owner, 2026-12-02): only the round being
 * fought and the next ones that fit (finished earlier rounds are hidden, their
 * winners stand in the slots). When the rows would be too small for a TV read
 * from far away, the two halves take turns every 15 s.
 */
export default function HallBracket({
  category, fights, events, bouts, nameOf, resolved = {},
}) {
  // the drawing area (below the round titles) is measured; a callback ref, as the element changes
  const [area, setArea] = useState(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [half, setHalf] = useState(0);
  useEffect(() => {
    if (!area) return undefined;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(area);
    return () => ro.disconnect();
  }, [area]);

  const template = category?.ko_template ?? [];
  const koFights = new Map(fights.filter((f) => f.category_id === category?.id && f.phase === 'ko' && f.ko_no)
    .map((f) => [f.ko_no, f]));
  const win = template.length && size.w ? hallWindow(template, koFights, size) : null;
  const pages = win?.groups.length ?? 1;
  useEffect(() => {
    if (pages < 2) { setHalf(0); return undefined; }
    const t = setInterval(() => setHalf((h) => (h + 1) % pages), 15000);
    return () => clearInterval(t);
  }, [pages]);

  if (!template.length || !win) {
    return <div className="hb-box"><div className="hb-rounds">&nbsp;</div><div className="hb-area" ref={setArea} /></div>;
  }

  const directKo = category.pool_size === 1;
  const rounds = matchRounds(template);
  const byNo = new Map(template.map((m) => [m.no, m]));
  const group = win.groups[Math.min(half, win.groups.length - 1)];
  const { low, active } = win;
  const cols = active - low + 1;
  const visible = (no) => { const r = rounds.get(no); return r >= low && r <= active; };

  // rows: each match without visible children takes one; a parent sits between its children
  const pos = new Map();
  let leaf = 0;
  const place = (no) => {
    const m = byNo.get(no);
    const kids = [m.red, m.white].filter(isWinnerRef).map(winnerRefNo).filter((k) => byNo.has(k) && visible(k));
    const ys = kids.map(place);
    const y = ys.length ? (ys[0] + ys[ys.length - 1]) / 2 : (leaf += 1) - 0.5;
    pos.set(no, { col: active - rounds.get(no), y });
    return y;
  };
  group.forEach(place);
  const rows = Math.max(leaf, 1);
  const colW = size.w / cols;
  const boxW = colW * 0.84;
  const rowH = size.h / rows;
  const boxH = Math.min(rowH * 0.88, 190);
  const font = Math.max(14, Math.min(boxH * 0.27, colW * 0.075, 40));

  const name = (f, m, side) => {
    const id = f?.[side === 'red' ? 'red_entry_id' : 'white_entry_id'];
    const code = side === 'red' ? m.red : m.white;
    const known = id ?? resolved[code];
    if (known) return { text: nameOf(known), known: true };
    if (isWinnerRef(code)) return { text: `Winner F-${winnerRefNo(code)}`, known: false };
    return { text: slotLabel(code, directKo), known: false };
  };

  const lines = [];
  for (const [no, p] of pos) {
    const m = byNo.get(no);
    [m.red, m.white].forEach((code, i) => {
      if (!isWinnerRef(code)) return;
      const from = pos.get(winnerRefNo(code));
      if (!from) return;
      const x1 = from.col * colW + boxW;
      const y1 = from.y * rowH;
      const x2 = p.col * colW;
      const y2 = p.y * rowH + (i === 0 ? -1 : 1) * boxH * 0.19;
      const mid = (x1 + x2) / 2;
      lines.push(<path key={`${no}-${i}`} d={`M${x1},${y1} H${mid} V${y2} H${x2}`} />);
    });
  }

  return (
    <div className="hb-box">
      <div className="hb-rounds">
        {Array.from({ length: cols }, (_, i) => (
          <span key={i} style={{ width: `${100 / cols}%` }}>{roundShort(active - i)}</span>
        ))}
        {pages > 1 && <span className="hb-half">{half === 0 ? 'Top half' : 'Bottom half'} · {half + 1}/{pages}</span>}
      </div>
      <div className="hb-area" ref={setArea}>
        <svg className="hb-lines" width={size.w} height={size.h}>{lines}</svg>
        {[...pos].map(([no, p]) => {
          const m = byNo.get(no);
          const f = koFights.get(no);
          const marks = f && f.status !== 'scheduled' ? fightMarks(category, f, events, bouts) : null;
          const winner = f?.status === 'finished' && f.winner_entry_id
            ? (f.winner_entry_id === f.red_entry_id ? 'red' : 'white') : null;
          return (
            <div key={no} className={`hb-match ${f?.status ?? ''}`}
              style={{ left: p.col * colW, top: p.y * rowH - boxH / 2, width: boxW, height: boxH, fontSize: font }}>
              <div className="hb-head">
                <strong>F-{no}</strong>
                <span>{f?.status === 'running' ? `now · Shiaijo ${f.shiaijo}` : f ? `Shiaijo ${f.shiaijo}` : ''}</span>
              </div>
              {['red', 'white'].map((side) => {
                const n = name(f, m, side);
                return (
                  <div key={side} className={`hb-slot ${side} ${winner ? (winner === side ? 'won' : 'lost') : ''} ${n.known ? '' : 'unknown'}`}>
                    <span className="hb-name">{n.text}</span>
                    {marks && <span className="hb-score">{marks[side]}</span>}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
