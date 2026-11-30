import { useState } from 'react';
import { updateTournament } from '../lib/api';

/**
 * Finish tournament (owner's test 2026-11-29): once every fight is done the
 * manager closes the tournament — status finished, it moves to the past
 * tournaments, the Table door closes, the court screens keep their last phase
 * (e.g. Closing ceremony). The owner can reopen it for a late correction.
 * In Manage and on Results.
 */
export default function FinishTournament({ tournament, allDone, isOwner, onDone }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (!tournament || !['running', 'finished'].includes(tournament.status)) return null;
  const set = async (status) => {
    setBusy(true); setMsg('');
    try { await updateTournament(tournament.id, { status }); await onDone?.(); }
    catch (e) { setMsg(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div id="g-finish" className="tp-actions ft-finish">
      {tournament.status === 'finished' ? (
        <>
          <strong>Tournament finished ✓</strong>
          {isOwner && (
            <button type="button" className="tp-btn secondary small" disabled={busy}
              onClick={() => { if (window.confirm('Reopen the tournament? It is running again: tables can join and fights can be corrected.')) set('running'); }}>
              Reopen
            </button>
          )}
        </>
      ) : (
        <button type="button" className="tp-btn" disabled={busy || !allDone}
          title={allDone ? 'Close the tournament' : 'Every fight must be finished first'}
          onClick={() => { if (window.confirm('Finish the tournament? It moves to the past tournaments and the tables are closed. The results stay on the public page.')) set('finished'); }}>
          Finish tournament
        </button>
      )}
      {msg && <span className="tp-message error">{msg}</span>}
    </div>
  );
}
