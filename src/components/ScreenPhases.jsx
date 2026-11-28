import { SCREEN_PHASES, phaseInfo, screenPhase } from '../lib/tournament/screenPhase.js';

/**
 * Manage, left column (owner, 2026-11-28): one button per phase of the day,
 * one under the other. A button switches what every court screen shows (logo,
 * slogan and the phase); only one is on at a time, a click on the lit one turns
 * it off (back to the fights). Any phase may be skipped. Start tournament is the
 * real start (readiness check below); nothing else depends on these buttons.
 */
export default function ScreenPhases({ tournament, busy, onSet }) {
  const running = tournament?.status === 'running';
  const shown = screenPhase(tournament);
  const goStart = () => {
    const el = document.getElementById('g-start');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  return (
    <aside id="g-screen-phases" className="screen-phases">
      <h4>Court screens</h4>
      <p className="tp-muted">Now: <strong>{shown ? phaseInfo(shown).button : 'Fights'}</strong></p>
      {SCREEN_PHASES.map((p) => {
        if (p.key === 'start') {
          return running
            ? <div key="start" className="sp-start done">Tournament running ✓</div>
            : <button key="start" type="button" className="sp-btn sp-start" onClick={goStart}>Start tournament ↓</button>;
        }
        const on = shown === p.key;
        const isDefault = on && !tournament?.screen_phase; // Registration / warmup before the start, nothing switched on
        return (
          <button key={p.key} type="button" className={`sp-btn ${on ? 'on' : ''}`} disabled={busy || isDefault}
            title={on ? 'On — click to show the fights again' : 'Show on every court screen'}
            onClick={() => onSet(on ? null : p.key)}>
            {p.button}
          </button>
        );
      })}
      <p className="tp-muted sp-hint">
        Only the court screens change. Click a lit button, or Start category, to go back to the fights.
        {!running && ' Before the start they show Registration / warmup.'}
      </p>
    </aside>
  );
}
