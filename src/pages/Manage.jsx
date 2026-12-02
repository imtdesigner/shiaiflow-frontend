import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BackToDashboard, Message, courtGridStyle, entryName, useTournament,
} from '../components/TournamentShell';
import { listBouts, listEntriesFor, listEventsFor, updateTournament } from '../lib/api';
import {
  correctFight, correctTeamBout, editResult, listMatchBouts, getPin, keepConflicts, koState, refightFight, listRunFights, myRole, replayConflicts, resetKoFighters, resetPoolOrder,
  setFightingSpirit, setKoFighters, setPin, setPoolOrder, setScreenPhase, startCategory, startTournament,
} from '../lib/runApi';
import { useRunChannel } from '../lib/useRunChannel';
import { slotLabel } from '../lib/tournament/ko.js';
import { POSITION_LABELS } from '../lib/tournament/team.js';

const POSITION_ORDER = ['senpo', 'jiho', 'chuken', 'fukusho', 'taisho', 'daihyosen'];
import { courtQueue, courtView, elsewhereTitle, tablesOpen } from '../lib/tournament/run.js';
import HallSetup from '../components/HallSetup';
import TableDevice, { COURT_SCREEN, SCOREKEEPING, courtScreenUrl } from '../components/TableDevice';
import { publicPath } from '../lib/tournament/days.js';
import PoolStandings, { poolMembers, usePoolData } from '../components/PoolStandings';
import {
  CorrectionLog, EditResultDialog, KoConflicts, KoFights, PoolOrderDialog, koConflicts,
} from '../components/ManagerCorrections';
import { koCheck, poolPlacesMap } from '../lib/tournament/corrections.js';
import { fightMarks } from '../lib/tournament/poolView.js';
import StartTournament from '../components/StartTournament';
import ScreenPhases from '../components/ScreenPhases';
import FinishTournament from '../components/FinishTournament';
import { SpiritManager } from '../components/FightingSpirit';
import { allFightsDone, phaseInfo } from '../lib/tournament/screenPhase.js';
import './TournamentPages.css';

const randomPin = () => String(Math.floor(1000 + Math.random() * 9000));

/**
 * Manage: start the tournament and watch every shiaijo live — the fight on
 * the court, what comes next, progress. One PIN per tournament for editors
 * and tables; they join at /join/<tournament> with it.
 */
function Manage() {
  const {
    tournamentId, tournament, categories, reload: reloadTournament, error: loadError, loading,
  } = useTournament();
  const [fights, setFights] = useState([]);
  const [entries, setEntries] = useState([]);
  const [pin, setPinState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [role, setRole] = useState(null);
  const [version, setVersion] = useState(0); // bumps after a correction: pools and the log refetch
  const [ordering, setOrdering] = useState(null); // { category, pool, order }
  const [editing, setEditing] = useState(null); // { category, fight }
  // check after a correction (owner, 2026-11-28): what changed and what the manager must decide, in a popup
  const [check, setCheck] = useState(null); // { categoryId | null, title, message, conflicts }
  const [teamFix, setTeamFix] = useState(null); // Correct on a team match: { fight, category, bouts } — pick the position

  useEffect(() => { myRole(tournamentId).then(setRole).catch(() => {}); }, [tournamentId]);

  const drawn = useMemo(() => categories.filter((c) => !['registration', 'cancelled'].includes(c.status)), [categories]);
  const notDrawn = categories.filter((c) => c.status === 'registration');
  const byId = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c])), [categories]);
  const courts = Array.from({ length: tournament?.shiaijo_count ?? 2 }, (_, i) => i + 1);
  const running = tournament?.status === 'running';
  const joinUrl = `${window.location.origin}/join/${tournamentId}`;

  const reload = useCallback(async () => {
    const ids = drawn.map((c) => c.id);
    try {
      const [fs, ens, p] = await Promise.all([listRunFights(ids), listEntriesFor(ids), getPin(tournamentId)]);
      setFights(fs);
      setEntries(ens);
      setPinState(p);
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  }, [drawn, tournamentId]);

  useEffect(() => { reload(); }, [reload]);
  // a change at a table may also change pool places (written after the fight): standings / KO check refetch them too
  useRunChannel(tournamentId, (tables) => {
    if (tables.has('tournaments') || tables.has('categories') || tables.has('*')) reloadTournament();
    reload(); setVersion((v) => v + 1);
  }, 500);

  // Correct: an individual fight is reopened; a team match asks which position bout (owner's test 2026-11-29)
  const correct = async (f, c) => {
    if (c?.kind !== 'team') {
      run(() => correctFight(f, c), `${f.label} reopened on shiaijo ${f.shiaijo} — score it again in the Scorekeeping manager.`);
      return;
    }
    try {
      const bs = await listMatchBouts(f.id);
      if (!bs.length) { run(() => correctFight(f, c), `${f.label} reopened on shiaijo ${f.shiaijo}.`); return; }
      setTeamFix({ fight: f, category: c, bouts: bs });
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const run = async (fn, ok) => {
    setBusy(true); setMsg({ type: '', text: '' });
    try { await fn(); await reloadTournament(); await reload(); setVersion((v) => v + 1); if (ok) setMsg({ type: 'success', text: ok }); }
    catch (e) { setMsg({ type: 'error', text: e.message }); }
    finally { setBusy(false); }
  };

  // categories whose pools have started: their standings
  const poolCats = drawn.filter((c) => c.pool_size !== 1
    && fights.some((f) => f.category_id === c.id && f.phase === 'pool' && f.status !== 'scheduled'));
  const poolData = usePoolData(poolCats.map((c) => c.id), fights, version);
  const entryNameById = (id) => { const e = entries.find((x) => x.id === id); return e ? entryName(e) : '—'; };

  // manager corrections (owner, 2026-11-24): KO checked against the pool places + KO results
  const koCats = drawn.filter((c) => fights.some((f) => f.category_id === c.id && f.phase === 'ko'));
  const koPools = usePoolData(koCats.filter((c) => c.pool_size !== 1).map((c) => c.id), fights, version).pools;
  const koStates = koConflicts(koCats, fights, koPools);
  // a KO fight already fought that now has the wrong fighters (e.g. after a pool fight was scored again
  // at a table): open the check popup by itself, once per new conflict
  const conflictKey = koStates.flatMap((st) => st.conflicts.map((c) => c.fight.id)).sort().join();
  const seenConflicts = useRef(null);
  useEffect(() => {
    const ids = conflictKey ? conflictKey.split(',') : [];
    if (seenConflicts.current === null) { seenConflicts.current = new Set(ids); return; } // already there when the page opened: the card shows them
    if (ids.some((id) => !seenConflicts.current.has(id))) {
      setCheck((c) => c ?? { categoryId: null, title: 'After a correction: KO fights to check', message: '', conflicts: ids.length });
    }
    seenConflicts.current = new Set(ids);
  }, [conflictKey]);
  const koDoneKey = fights.filter((f) => f.phase === 'ko' && f.status === 'finished').map((f) => `${f.id}:${f.finished_at}`).join();
  const [koMarks, setKoMarks] = useState({ events: [], bouts: [] });
  useEffect(() => {
    const ids = koDoneKey ? koDoneKey.split(',').map((k) => k.split(':')[0]) : [];
    if (!ids.length) { setKoMarks({ events: [], bouts: [] }); return; }
    Promise.all([listEventsFor(ids), listBouts(ids)]).then(([events, bouts]) => setKoMarks({ events, bouts })).catch(() => {});
  }, [koDoneKey]);
  const refight = (f, c) => {
    const running = f.status === 'running';
    if (!window.confirm(`${f.label}: fight again from zero?\n\nThe result${running ? ' of the running fight' : ''} (points, time, encho) is wiped — kept in the Corrections log — and the fight goes first on shiaijo ${f.shiaijo}.${running ? '\nTell the table first.' : ''}`)) return;
    run(async () => {
      await refightFight(c, f);
      const st = f.phase === 'ko' ? await koState(c).catch(() => null) : null;
      setCheck({ categoryId: c.id, title: `${f.label}: to be fought again`,
        message: `First on shiaijo ${f.shiaijo}, from zero.${f.phase === 'ko' ? ' A KO fight not started yet can get other fighters with "Change fighters…".' : ' The pool places follow when it is fought.'}`,
        conflicts: st?.conflicts.length ?? 0 });
    }, `${f.label}: to be fought again from zero, first on shiaijo ${f.shiaijo}.`);
  };
  const courtFree = (f) => !busy && !fights.some((x) => x.status === 'running' && x.shiaijo === f.shiaijo);
  const orderPreview = (category, pool, order) => {
    const ko = fights.filter((f) => f.category_id === category.id && f.phase === 'ko');
    const others = koPools.filter((p) => p.category_id === category.id && p.id !== pool.id);
    const mine = { ...pool, pool_entries: order.map((entry_id, i) => ({ entry_id, final_place: i + 1 })) };
    const { auto, conflicts } = koCheck(ko, poolPlacesMap([...others, mine], category.advancing));
    const label = (id) => ko.find((f) => f.id === id)?.label;
    return {
      changes: auto.map((u) => `${label(u.id)}: ${u.red_entry_id ? entryNameById(u.red_entry_id) : '—'} – ${u.white_entry_id ? entryNameById(u.white_entry_id) : '—'}`),
      conflicts: conflicts.map((c) => c.fight.label),
    };
  };

  const name = (f, side) => {
    const id = side === 'red' ? f.red_entry_id : f.white_entry_id;
    const e = entries.find((x) => x.id === id);
    if (e) return entryName(e);
    const code = side === 'red' ? f.red_code : f.white_code;
    return code ? slotLabel(code, byId[f.category_id]?.pool_size === 1) : '—';
  };

  if (loading) return <div className="tp-page">Loading…</div>;
  if (loadError) return <div className="tp-page"><Message type="error">{loadError}</Message></div>;
  if (role === 'scorer') {
    return (
      <div className="tp-page">
        <h2>Table</h2>
        <p className="tp-subtitle">{tournament?.name}</p>
        <div className="tp-card">{tournament && <TableDevice tournament={tournament} />}</div>
      </div>
    );
  }

  // owner's test 2026-12-01: the All fights finished card also at the bottom of the page
  const doneCard = (running || tournament?.status === 'finished') && allFightsDone(fights) && (
        <div className="tp-card mg-done">
          <h3 style={{ marginTop: 0 }}>All fights are finished</h3>
          <div className="tp-actions">
            {/* owner's test 2026-11-29: results, screens and Finish in one place */}
            <Link className="tp-btn mg-results" to={`/tournament/${tournamentId}/results`}>Results →</Link>
            {running && !['finished', 'awarding', 'closing'].includes(tournament?.screen_phase) && (
              <button type="button" className="tp-btn secondary small" disabled={busy}
                onClick={() => run(() => setScreenPhase(tournamentId, 'finished'), 'Court screens: All fights finished — Awarding ceremony soon.')}>
                Show "All fights finished" on the court screens
              </button>
            )}
          </div>
          <FinishTournament tournament={tournament} allDone isOwner={role === 'owner'} onDone={reloadTournament} />
        </div>
      );

  return (
    <div className="tp-page">
      <BackToDashboard />
      <h2>Manage tournament</h2>
      <p className="tp-subtitle">{tournament?.name}</p>
      <div className="manage-layout">
      <ScreenPhases tournament={tournament} busy={busy}
        onStart={() => {
          if (!window.confirm('Start the tournament now? The order of fights on every shiaijo is frozen.')) return;
          run(() => startTournament(tournament, categories), 'Tournament started. Every shiaijo has its order of fights.');
        }}
        onSet={(phase) => run(() => setScreenPhase(tournamentId, phase), phase ? `Court screens: ${phaseInfo(phase).button}.` : 'Court screens: fights.')} />
      <div className="manage-main">
      <Message type={msg.type || 'info'}>{msg.text}</Message>
      {doneCard}
      {!running && tournament?.status !== 'finished' && <StartTournament tournament={tournament} categories={categories} onStarted={async () => { await reloadTournament(); await reload(); }} />}

      <div className="tp-card">
        <h3>
          Status <span className={`tp-badge ${running ? 'ok' : ''}`}>{tournament?.status}</span>
        </h3>
        {notDrawn.length > 0 && (
          <Message type="info">
            Not drawn yet: {notDrawn.map((c) => c.name).join(', ')}. <Link to={`/tournament/${tournamentId}/drawings`}>Draw</Link>
          </Message>
        )}
        <div className="tp-actions">
          <Link className="tp-btn secondary" to={`/tournament/${tournamentId}/fights`}>Fight plan</Link>
          <Link className="tp-btn secondary" to={`/tournament/${tournamentId}/shiaijo`}>Shiaijo plan</Link>
          <Link className="tp-btn secondary" to={`/tournament/${tournamentId}/results`}>Results{tournament?.fighting_spirit !== false ? ' + Fighting spirit' : ''}</Link>
          <Link className="tp-btn secondary" to={`/tournament/${tournamentId}/paper`}>Paper backup</Link>
        </div>
        {running && <p className="tp-muted">Running: the scorekeeping managers and court screens are live. Categories drawn later are added at the end of their courts.</p>}
      </div>

      <HallSetup tournamentId={tournamentId} courts={courts.length} />

      <div id="g-pin" className="tp-card">
        <h3>PIN for editors and tables</h3>
        <p className="tp-muted" style={{ marginTop: 0 }}>
          One PIN for this tournament. Before the start it lets editors change the tournament; on the tournament day the same
          PIN opens the tables (each picks its shiaijo: Scorekeeping manager + Court screen; they wait until the start). Share <strong>{joinUrl}</strong>.
        </p>
        {!running && tournament?.status !== 'finished' && (
          <p className="tp-muted">
            Tables: {tablesOpen(tournament) ? <strong>open</strong> : <>open on the tournament day.{' '}
              <button type="button" className="tp-btn secondary small" disabled={busy}
                onClick={() => run(() => updateTournament(tournamentId, { tables_open_at: new Date().toISOString() }), 'Tables are open: they can join with the PIN now.')}>
                Open tables now
              </button></>}
          </p>
        )}
        <div className="tp-actions">
          <strong style={{ fontSize: '1.4rem', letterSpacing: '0.2em' }}>{pin ?? '—'}</strong>
          <button type="button" className="tp-btn secondary small" disabled={busy}
            onClick={() => run(() => setPin(tournamentId, randomPin()))}>
            {pin ? 'New PIN' : 'Create PIN'}
          </button>
          {courts.map((n) => (
            <Link key={n} className="tp-btn small" to={`/tournament/${tournamentId}/score?court=${n}`}>{SCOREKEEPING} {n}</Link>
          ))}
        </div>
      </div>

      <div id="g-displays" className="tp-card">
        <h3>Court screens (monitors)</h3>
        <p className="tp-muted" style={{ marginTop: 0 }}>
          For the monitor next to each shiaijo: the fight in progress, the last result and the next fights — no timer.
          Anyone with the link can open it (no login); the tournament must be published. Shiro is left, aka right;
          the ⇄ Sides button on the screen swaps them for that monitor.
        </p>
        <div className="tp-actions">
          {courts.map((n) => (
            <a key={n} className="tp-btn secondary small" href={courtScreenUrl(tournament, n)} target="_blank" rel="noreferrer">
              {COURT_SCREEN} {n} ↗
            </a>
          ))}
          <a className="tp-btn secondary small" href={`${publicPath(tournament)}/hall`} target="_blank" rel="noreferrer"
            title="One big monitor for the whole hall: every shiaijo, the pools and the bracket of the category being fought">
            Hall screen ↗
          </a>
        </div>
      </div>

      <div className="court-grid" style={courtGridStyle(courts.length)}>
        {courts.map((n) => {
          const queue = courtQueue(fights, drawn, n);
          const view = courtView(queue, fights);
          const now = view.current;
          const done = queue.filter((f) => f.status === 'finished').length;
          const { next } = view;
          return (
            <div className="tp-pool" key={n}>
              <h4>Shiaijo {n} <span className="tp-muted">· {done}/{queue.length} done</span></h4>
              {now ? (
                <p>
                  <span className={`tp-badge ${now.status === 'running' ? 'ok' : ''}`}>{now.status === 'running' ? 'fighting' : 'next'}</span>
                  {' '}<strong>{now.label}</strong> {byId[now.category_id]?.name}<br />
                  <span className="aka">{name(now, 'red')}</span> – <span className="shiro">{name(now, 'white')}</span>
                </p>
              ) : view.waiting ? (
                <p>
                  <span className="tp-badge warn">next category</span> <strong>{byId[view.waiting]?.name}</strong><br />
                  {running && (
                    <button type="button" className="tp-btn small" style={{ marginTop: '0.4rem' }} disabled={busy}
                      onClick={() => run(() => startCategory(view.waiting), `${byId[view.waiting]?.name} started — its fights are on the screens.`)}>
                      Start category {byId[view.waiting]?.name}
                    </button>
                  )}
                </p>
              ) : <p className="tp-muted">{queue.length && done === queue.length ? 'All fights done.' : 'Waiting.'}</p>}
              {view.elsewhere && (
                <p className="tp-muted">{byId[view.elsewhere.category]?.name} — {elsewhereTitle(view.elsewhere.fights)}</p>
              )}
              {next.length > 0 && (
                <ol>
                  {next.map((f) => <li key={f.id}><strong>{f.label}</strong> {name(f, 'red')} – {name(f, 'white')}</li>)}
                </ol>
              )}
              {view.nextCategory && <p className="tp-muted">Then: {byId[view.nextCategory]?.name} (starts with Start category)</p>}
            </div>
          );
        })}
      </div>

      <KoConflicts states={koStates} nameOf={entryNameById} busy={busy}
        onReplay={(c, list) => run(() => replayConflicts(c, list), `${list.map((x) => x.fight.label).join(', ')}: to be fought again — first on ${list.length === 1 ? 'its shiaijo' : 'their shiaijos'}.`)}
        onKeep={(c, list) => run(() => keepConflicts(c, list), `${list.map((x) => x.fight.label).join(', ')}: kept as fought.`)} />

      {poolCats.length > 0 && (
        <div className="tp-card" id="g-standings">
          <h3>Pool standings</h3>
          <p className="tp-muted" style={{ marginTop: 0 }}>
            Live, by each category's ranking criteria. To change a result, open Fights under the pool and press Correct — the fight is
            reopened on its shiaijo and the table scores it again; the standings and the KO follow. If the fights cannot give the right
            order, "Change order…" sets the places by hand.
          </p>
          {poolCats.map((c) => (
            <div key={c.id}>
              <h4>{c.name}</h4>
              <div className="pool-standings-grid">
                {poolData.pools.filter((p) => p.category_id === c.id).map((p) => (
                  <PoolStandings key={p.id} category={c} pool={p} members={poolMembers(p)}
                    fights={fights} events={poolData.events} bouts={poolData.bouts} known={poolData.known} nameOf={entryNameById}
                    canCorrect={courtFree}
                    onOrder={(pool, order) => setOrdering({ category: c, pool, order })}
                    onEdit={(f) => setEditing({ category: c, fight: f })}
                    onRefight={(f) => refight(f, c)}
                    onCorrect={(f) => correct(f, c)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <KoFights states={koStates} entries={entries} nameOf={entryNameById} busy={busy} canCorrect={courtFree}
        marksOf={(f) => fightMarks(byId[f.category_id], f, koMarks.events, koMarks.bouts)}
        onCorrect={correct}
        onEdit={(f, c) => setEditing({ category: c, fight: f })}
        onRefight={refight}
        onSetFighters={(c, f, red, white, reason) => run(() => setKoFighters(c, f, red, white, reason), `${f.label}: fighters changed.`)}
        onResetFighters={(c, f) => run(() => resetKoFighters(c, f), `${f.label}: back to the bracket.`)} />

      {tournament?.fighting_spirit !== false && (
        <SpiritManager categories={drawn} version={version}
          onPick={async (categoryId, competitorId) => { await setFightingSpirit(categoryId, competitorId); await reloadTournament(); }} />
      )}
      <CorrectionLog tournamentId={tournamentId} categories={categories} nameOf={entryNameById} version={version} />
      {doneCard}

      {editing && (
        <EditResultDialog category={editing.category} fight={editing.fight} nameOf={entryNameById} busy={busy} onClose={() => setEditing(null)}
          onSave={(bout, res) => run(async () => {
            const out = await editResult(editing.category, editing.fight, bout, res);
            const st = await koState(editing.category).catch(() => null);
            setCheck({ categoryId: editing.category.id, title: `${editing.fight.label}: result saved`, message: out?.message ?? '',
              conflicts: st?.conflicts.length ?? 0, auto: st?.auto.length ?? 0 });
            setEditing(null);
          }, `${editing.fight.label}: result saved.`)} />
      )}

      {teamFix && (
        <div className="st-popup-back" onClick={() => setTeamFix(null)}>
          <div className="st-popup mc-order" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="st-popup-close" onClick={() => setTeamFix(null)} title="Close">✕</button>
            <h3>Correct {teamFix.fight.label} — which bout?</h3>
            <p className="tp-muted">The bout is reopened on shiaijo {teamFix.fight.shiaijo}; the table scores it again and finishes the team match.</p>
            <div className="tp-actions">
              {[...teamFix.bouts].sort((a, b) => POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position)).map((b) => (
                <button key={b.id} type="button" className="tp-btn secondary" disabled={busy || b.status !== 'finished'}
                  onClick={() => { const t = teamFix; setTeamFix(null); run(() => correctTeamBout(t.fight, b, t.category), `${t.fight.label} ${POSITION_LABELS[b.position]} reopened on shiaijo ${t.fight.shiaijo} — score it again in the Scorekeeping manager.`); }}>
                  {POSITION_LABELS[b.position]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {check && (() => {
        const states = koStates.filter((st) => !check.categoryId || st.category.id === check.categoryId);
        const open = states.some((st) => st.conflicts.length);
        return (
          <div className="st-popup-back" onClick={() => setCheck(null)}>
            <div className="st-popup mc-order" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="st-popup-close" onClick={() => setCheck(null)} title="Close">✕</button>
              <h3>{check.title}</h3>
              {check.message && <p>{check.message}</p>}
              {open ? (
                <KoConflicts states={states} nameOf={entryNameById} busy={busy}
                  onReplay={(c, list) => run(async () => { await replayConflicts(c, list); setCheck(null); }, `${list.map((x) => x.fight.label).join(', ')}: to be fought again — first on ${list.length === 1 ? 'its shiaijo' : 'their shiaijos'}.`)}
                  onKeep={(c, list) => run(async () => { await keepConflicts(c, list); setCheck(null); }, `${list.map((x) => x.fight.label).join(', ')}: kept as fought.`)} />
              ) : check.conflicts ? (
                <p className="tp-muted">Checking the KO…</p>
              ) : (
                <p>
                  <span className="tp-badge ok">checked</span>{' '}
                  No fight already fought is affected.{check.auto ? ' KO fights not started yet got the right fighters.' : ''} Nothing to decide.
                </p>
              )}
              <div className="tp-actions"><button type="button" className="tp-btn secondary" onClick={() => setCheck(null)}>Close</button></div>
            </div>
          </div>
        );
      })()}

      {ordering && (
        <PoolOrderDialog category={ordering.category} pool={ordering.pool} order={ordering.order} nameOf={entryNameById} busy={busy}
          preview={(order) => orderPreview(ordering.category, ordering.pool, order)}
          onSave={(order, reason) => run(async () => {
            await setPoolOrder(ordering.category, ordering.pool, order, reason);
            const st = await koState(ordering.category).catch(() => null);
            setCheck({ categoryId: ordering.category.id, title: `Pool ${ordering.pool.number}: order saved`, message: '',
              conflicts: st?.conflicts.length ?? 0, auto: st?.auto.length ?? 0 });
            setOrdering(null);
          }, `Pool ${ordering.pool.number}: order saved.`)}
          onReset={() => run(async () => { await resetPoolOrder(ordering.category, ordering.pool); setOrdering(null); }, `Pool ${ordering.pool.number}: back to the computed order.`)}
          onClose={() => setOrdering(null)} />
      )}
      </div>
      </div>
    </div>
  );
}

export default Manage;
