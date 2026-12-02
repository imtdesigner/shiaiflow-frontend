import { useEffect, useRef, useState } from 'react';
import { clock, phaseInfo, warmupLeft } from '../lib/tournament/screenPhase.js';

/**
 * Court screen phase over the fights (owner, 2026-11-28): ShiaiFlow logo and
 * "taikai made simple" drifting slowly, the phase in big letters under it.
 * End warmup counts 2 minutes down (not a fight timer), then "Warmup over —
 * line up". The fights stay loaded underneath: switching back is instant.
 */
export default function ScreenSaver({ phase, phaseAt, court, tournamentName, idle, onFullScreen }) {
  const info = phaseInfo(phase);
  // countdown start: when this screen saw the switch live; after a reload, the server time of the switch
  const seen = useRef({ at: phaseAt, start: Date.parse(phaseAt) });
  if (seen.current.at !== phaseAt) seen.current = { at: phaseAt, start: Date.now() };
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (phase !== 'warmup_end') return undefined;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [phase]);
  if (!info) return null;
  const left = phase === 'warmup_end' ? warmupLeft(seen.current.start, now) : null;

  return (
    <div className={`ss-page ${idle ? 'idle' : ''}`}>
      <button type="button" className="ss-full" onClick={onFullScreen} title="Full screen">⛶ Full screen</button>
      <div className="ss-drift">
        <div className="ss-logo"><span className="shiai">Shiai</span><span className="flow">Flow</span></div>
        <div className="ss-kanji">試合フロー</div>
        <div className="ss-slogan">taikai made simple</div>
        {phase === 'warmup_end' ? (
          left > 0 ? (
            <>
              <div className="ss-title">{info.title}</div>
              <div className="ss-count">{clock(left)}</div>
            </>
          ) : (
            <>
              <div className="ss-title">Warmup over</div>
              <div className="ss-sub">Line up</div>
            </>
          )
        ) : (
          <>
            <div className="ss-title">{info.title}</div>
            {info.sub && <div className="ss-sub">{info.sub}</div>}
          </>
        )}
      </div>
      <div className="ss-foot">{court ? `Shiaijo ${court} · ` : ''}{tournamentName}</div>
    </div>
  );
}
