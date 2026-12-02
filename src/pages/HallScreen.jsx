import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import HallBracket from '../components/HallBracket';
import ScreenSaver from '../components/ScreenSaver';
import { entryName } from '../components/TournamentShell';
import {
  getTournament, listBouts, listCategories, listEntriesFor, listEventsFor, listPools, resolveTournament,
} from '../lib/api';
import { listRunFights } from '../lib/runApi';
import { useRunChannel } from '../lib/useRunChannel';
import { isUuid } from '../lib/tournament/days.js';
import { directKoQualifiers } from '../lib/tournament/draw.js';
import { hallCategory } from '../lib/tournament/hallView.js';
import { slotLabel } from '../lib/tournament/ko.js';
import { fightMarks, poolStandings } from '../lib/tournament/poolView.js';
import { courtQueue, courtView, elsewhereTitle, phaseLabel } from '../lib/tournament/run.js';
import { screenPhase } from '../lib/tournament/screenPhase.js';
import './CourtDisplay.css';
import './HallScreen.css';

/**
 * /<tournament>/hall: the big monitor for the whole hall (owner, 2026-12-02).
 * Top: every shiaijo with the fight on now (or next) and the next two. Below:
 * the category being fought — its pools (live standings, places once a pool is
 * over) and its KO bracket from the round being fought on. Between categories
 * the shiaijos show "Next category" and its first fights; outside the fights
 * the court screen phases (warmup, ceremonies…) as on the court screens.
 * Read-only, anyone with the link, no navbar.
 */
export default function HallScreen() {
  const { tournamentId: key } = useParams();
  // ?category=<name>: keep one category on the screen (otherwise the one being fought)
  const [search] = useSearchParams();
  const pinned = search.get('category')?.trim().toLowerCase() || null;
  const [tid, setTid] = useState(null);
  const [tournament, setTournament] = useState(null);
  const [categories, setCategories] = useState([]);
  const [pools, setPools] = useState([]);
  const [fights, setFights] = useState([]);
  const [entries, setEntries] = useState([]);
  const [events, setEvents] = useState([]);
  const [bouts, setBouts] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    resolveTournament(key, isUuid(key))
      .then((r) => (r.id ? setTid(r.id) : setError('No published tournament with this link.')))
      .catch(() => setError('No published tournament with this link.'));
  }, [key]);

  const drawnOf = (cats) => cats.filter((c) => !['registration', 'cancelled'].includes(c.status));
  const fightData = async (fs, cats) => {
    const started = fs.filter((f) => f.status !== 'scheduled');
    const teamIds = new Set(cats.filter((c) => c.kind === 'team').map((c) => c.id));
    return Promise.all([
      listEventsFor(started.map((f) => f.id)),
      listBouts(started.filter((f) => teamIds.has(f.category_id)).map((f) => f.id)),
    ]);
  };

  const load = useCallback(async () => {
    if (!tid) return;
    try {
      const [t, cats] = await Promise.all([getTournament(tid), listCategories(tid)]);
      const ids = drawnOf(cats).map((c) => c.id);
      const [fs, ens, ps] = await Promise.all([listRunFights(ids), listEntriesFor(ids), listPools(ids)]);
      const [evs, bs] = await fightData(fs, cats);
      setTournament(t); setCategories(cats); setFights(fs); setEntries(ens); setPools(ps); setEvents(evs); setBouts(bs);
      setError('');
    } catch {
      setError('This tournament is not published, or it does not exist.');
    }
  }, [tid]);

  // live: fights, points and bouts on every change; places (pools) when a pool fight finishes; the rest every 30 s
  const loadLive = useCallback(async (tables) => {
    if (tables?.has('*') || tables?.has('categories') || tables?.has('pools')) { load(); return; }
    if (tables?.has('tournaments')) getTournament(tid).then(setTournament).catch(() => {});
    const ids = drawnOf(categories).map((c) => c.id);
    if (!ids.length) { load(); return; }
    try {
      const fs = await listRunFights(ids);
      const [evs, bs] = await fightData(fs, categories);
      const poolDone = (list) => list.filter((f) => f.phase !== 'ko' && f.status === 'finished').length;
      if (poolDone(fs) !== poolDone(fights)) listPools(ids).then(setPools).catch(() => {});
      setFights(fs); setEvents(evs); setBouts(bs);
    } catch { /* the 30 s refresh tries again */ }
  }, [categories, fights, load, tid]);

  useEffect(() => { load(); }, [load]);
  useRunChannel(tid, loadLive, 500);
  useEffect(() => {
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  // keep the screen on; hide the pointer after 3 s
  useEffect(() => {
    let lock = null;
    const ask = async () => {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return;
      try { lock = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ }
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); };
  }, []);
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t = setTimeout(() => setIdle(true), 3000);
    const move = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), 3000); };
    window.addEventListener('pointermove', move);
    return () => { clearTimeout(t); window.removeEventListener('pointermove', move); };
  }, []);
  const fullScreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const drawn = useMemo(() => drawnOf(categories), [categories]);
  const byCat = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c])), [categories]);
  const entryById = useMemo(() => Object.fromEntries(entries.map((e) => [e.id, e])), [entries]);
  const courts = Array.from({ length: tournament?.shiaijo_count ?? 2 }, (_, i) => i + 1);
  const views = useMemo(() => courts.map((n) => {
    const queue = courtQueue(fights, drawn, n);
    return { court: n, queue, ...courtView(queue, fights, { count: 2 }) };
  }), [fights, drawn, courts.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const catId = drawn.find((c) => pinned && c.name.toLowerCase() === pinned)?.id ?? hallCategory(views, fights, drawn);
  const cat = byCat[catId] ?? null;

  if (error) return <div className="cd-page cd-empty"><p>{error}</p><Link to="/">ShiaiFlow</Link></div>;
  if (!tournament) return <div className="cd-page cd-empty"><p>Loading…</p></div>;

  const nameOf = (id) => entryName(entryById[id]);
  const name = (f, side) => {
    const id = side === 'red' ? f.red_entry_id : f.white_entry_id;
    if (id) return nameOf(id);
    const code = side === 'red' ? f.red_code : f.white_code;
    return code ? slotLabel(code, byCat[f.category_id]?.pool_size === 1) : '—';
  };
  const info = (f) => `${f.label} · ${byCat[f.category_id]?.name ?? ''} · ${phaseLabel(byCat[f.category_id], f)}`;
  const marks = (f) => (f.status === 'scheduled' ? null : fightMarks(byCat[f.category_id], f, events, bouts));

  const fightRow = (f, big) => {
    const m = marks(f);
    const draw = f.status === 'finished' && !f.winner_entry_id;
    return (
      <div className={`hs-fight ${big ? 'big' : ''} ${f.status}`}>
        <div className="hs-info">
          {big && <span className={`hs-badge ${f.status}`}>{f.status === 'running' ? 'now' : 'next'}</span>}
          {info(f)}
        </div>
        <div className="hs-pair">
          <span className="hs-name red">{name(f, 'red')}</span>
          <span className="hs-score">
            {m ? <>{m.red || '–'}<span className="hs-vs">{draw ? 'X' : f.is_encho ? 'E' : ':'}</span>{m.white || '–'}</> : <span className="hs-vs">–</span>}
          </span>
          <span className="hs-name white">{name(f, 'white')}</span>
        </div>
      </div>
    );
  };

  const courtBox = (v) => {
    const open = v.queue.filter((f) => f.status !== 'finished');
    // between categories: "Next category" with its first fights
    const firstOfNext = v.waiting ? open.filter((f) => f.category_id === v.waiting).slice(0, 2) : [];
    return (
      <section className="hs-court" key={v.court}>
        <h2>SHIAIJO {v.court}</h2>
        {v.current ? fightRow(v.current, true)
          : v.elsewhere ? <p className="hs-note">{byCat[v.elsewhere.category]?.name} — {elsewhereTitle(v.elsewhere.fights)}</p>
            : v.waiting ? <p className="hs-note">Next category: <strong>{byCat[v.waiting]?.name}</strong></p>
              : <p className="hs-note">{v.queue.length && !open.length ? 'All fights finished.' : 'Waiting for the next fight…'}</p>}
        <div className="hs-next">
          {(v.waiting ? firstOfNext : v.next).map((f) => <div key={f.id}>{fightRow(f, false)}</div>)}
          {!v.waiting && v.nextCategory && <p className="hs-note small">Next category: <strong>{byCat[v.nextCategory]?.name}</strong></p>}
        </div>
      </section>
    );
  };

  // pools of the category: live standings (places once decided)
  const catPools = cat ? pools.filter((p) => p.category_id === cat.id).sort((a, b) => a.number - b.number) : [];
  const catFights = cat ? fights.filter((f) => f.category_id === cat.id) : [];
  const direct = cat?.pool_size === 1;
  const poolFights = catFights.filter((f) => f.phase === 'pool' || f.phase === 'ipponshobu');
  const poolsOver = poolFights.length > 0 && poolFights.every((f) => f.status === 'finished');
  const members = (p) => [...(p.pool_entries ?? [])].sort((a, b) => a.position - b.position).map((pe) => pe.entry_id);
  const resolved = direct ? directKoQualifiers(catPools.map(members)) : {};
  const poolBox = (p) => {
    const pf = poolFights.filter((f) => f.pool_id === p.id);
    const computed = poolStandings(cat, members(p), pf, events, bouts);
    const place = new Map((p.pool_entries ?? []).map((pe) => [pe.entry_id, pe.final_place]));
    const s = p.manual_order
      ? { ...computed, status: 'decided', table: [...computed.table].sort((a, b) => (place.get(a.id) ?? 99) - (place.get(b.id) ?? 99)) }
      : computed;
    const decided = s.status === 'decided';
    const running = pf.some((f) => f.status === 'running');
    const courtsOf = [...new Set(pf.map((f) => f.shiaijo))].join(', ');
    return (
      <div key={p.id} className={`hs-pool ${decided ? 'decided' : ''} ${running ? 'running' : ''}`}>
        <h4>Pool {p.number}<span>{decided ? 'final' : running ? 'now' : `${s.played}/${s.total}`}{courtsOf ? ` · Shiaijo ${courtsOf}` : ''}</span></h4>
        <table>
          <thead><tr><th /><th /><th>W</th><th>L</th><th>D</th><th>+</th></tr></thead>
          <tbody>
            {s.table.map((r, i) => (
              <tr key={r.id} className={decided && i < (cat.advancing ?? 0) ? 'through' : ''}>
                <td className="pl">{decided ? i + 1 : ''}</td>
                <td className="nm">{nameOf(r.id)}</td>
                <td>{r.wins}</td><td>{r.losses}</td><td>{r.draws}</td><td>{r.scored}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {s.status === 'ipponshobu' && <p>Ipponshobu for place {s.ipponshobu.place}</p>}
        {s.status === 'replay' && <p>Pool fought again</p>}
      </div>
    );
  };

  const phase = screenPhase(tournament);
  const hasKo = !!cat?.ko_template?.length;
  const layout = direct || !catPools.length ? 'ko-only' : !hasKo ? 'pools-only' : poolsOver ? 'ko-wide' : 'pools-wide';
  // pools: two columns from 3 pools (beside the bracket after the pools: one column up to 4 pools)
  const n = catPools.length;
  const narrow = layout === 'ko-wide';
  const poolCols = n <= (narrow ? 4 : 2) ? 1 : 2;
  const poolFont = narrow ? (n <= 4 ? 1.1 : 0.8) : n > 6 ? 0.95 : n > 4 ? 1.1 : 1.3;

  return (
    <div className={`hs-page ${idle ? 'idle' : ''}`}>
      {phase && (
        <ScreenSaver phase={phase} phaseAt={tournament.screen_phase_at} court={null}
          tournamentName={tournament.name} idle={idle} onFullScreen={fullScreen} />
      )}
      <header className="hs-head">
        <span className="hs-cat">{cat?.name ?? ''}</span>
        <span className="hs-tournament">{tournament.name}</span>
        <button type="button" className="hs-tool" onClick={fullScreen} title="Full screen (again to leave)">⛶ Full screen</button>
      </header>
      <div className="hs-courts" style={{ gridTemplateColumns: `repeat(${courts.length}, 1fr)` }}>
        {views.map(courtBox)}
      </div>
      {cat && (
        <main className={`hs-main ${layout}`}>
          {layout !== 'ko-only' && (
            <div className="hs-pools" style={{ gridTemplateColumns: `repeat(${poolCols}, 1fr)`, fontSize: `${poolFont}vw` }}>
              {catPools.map(poolBox)}
            </div>
          )}
          {hasKo && layout !== 'pools-only' && (
            <div className="hs-bracket">
              <HallBracket category={cat} fights={fights} events={events} bouts={bouts} nameOf={nameOf} resolved={resolved} />
            </div>
          )}
        </main>
      )}
    </div>
  );
}
