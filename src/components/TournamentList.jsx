import { Link } from 'react-router-dom';
import { matchesQuery } from '../lib/tournament/search.js';
import { publicPath } from '../lib/tournament/days.js';
import { tablesOpen } from '../lib/tournament/run.js';
import { fmtDate, fmtShortDateTime } from '../lib/format.js';

export { fmtDate };

/** Status of a published tournament for the lists: signup open / closed, ongoing, finished. */
export function tournamentState(t) {
  if (t.status === 'running') return { label: 'Ongoing', cls: 'ok' };
  if (t.status === 'finished' || (t.end_date && t.end_date < new Date().toISOString().slice(0, 10))) {
    return { label: 'Finished', cls: '' };
  }
  const closed = !t.registration_open || (t.registration_deadline && new Date(t.registration_deadline) < new Date());
  if (closed) return { label: 'Signup closed', cls: 'warn' };
  return {
    label: t.registration_deadline
      ? `Signup open until ${fmtShortDateTime(t.registration_deadline)}`
      : 'Signup open',
    cls: 'ok',
    signup: true,
  };
}

/**
 * "Organized by KK Rijeka ✓ verified" (dojo / federation) or, for an
 * individual, "PERSONAL tournament · organized by Ivan Horvat" — a person's
 * tournament never carries a dojo or federation name.
 */
export function OrganizerLine({ organizer }) {
  if (!organizer) return null;
  if (organizer.kind === 'person') {
    return <><span className="tp-badge personal" title="Organized by an individual, not by a dojo or federation">Personal tournament</span> organized by {organizer.name}</>;
  }
  return (
    <>
      Organized by {organizer.name}
      {organizer.verified ? <span className="tp-badge ok" title="Verified organization">✓ verified</span> : null}
    </>
  );
}

/**
 * Published tournaments as cards. Active ones get the ways in (competitor /
 * live results, editor or table with the PIN, owner); past ones open their
 * public page with the setup and results.
 */
export default function TournamentList({ tournaments, query = '', past = false, emptyText }) {
  const q = query.trim();
  const shown = (tournaments ?? []).filter((t) => matchesQuery(t, q, tournamentState(t).label));
  return (
    <div className="home-tournaments">
      {tournaments === null && <p>Loading tournaments…</p>}
      {tournaments && q && shown.length > 0 && <p className="tp-muted">{shown.length} of {tournaments.length}</p>}
      {tournaments && shown.length === 0 && <p>{q ? 'No tournament matches the search.' : emptyText}</p>}
      {shown.map((t) => {
        const st = tournamentState(t);
        return (
          <div className="home-tournament" key={t.id}>
            <div className="home-tournament-info">
              {t.logo_url && <img className="home-tournament-logo" src={t.logo_url} alt="" />}
              <h3><Link to={past ? `/t/${t.id}` : publicPath(t)}>{t.name}</Link></h3>
              <p>
                {fmtDate(t.start_date)}{t.end_date && t.end_date !== t.start_date ? ` – ${fmtDate(t.end_date)}` : ''}
                {(t.venue || t.city) && ` · ${[t.venue, t.city, t.country].filter(Boolean).join(', ')}`}
              </p>
              {t.organizer && <p className="tp-muted"><OrganizerLine organizer={t.organizer} /></p>}
              {t.categories?.length > 0 && <p className="tp-muted">{t.categories.map((c) => c.name).join(' · ')}</p>}
              <span className={`tp-badge ${st.cls}`}>{st.label}</span>
            </div>
            <div className="home-tournament-actions">
              {past ? (
                <Link className="tp-btn" to={`/t/${t.id}`}>Results &amp; setup</Link>
              ) : (
                <>
                  <Link className="tp-btn home-main-btn" to={publicPath(t)}>
                    {t.status === 'running' ? 'Live results' : st.signup ? 'View / Register' : 'View'}
                  </Link>
                  <span className="home-door-btns">
                    <Link className="tp-btn secondary" to={`/join/${t.id}?as=editor`}>Editor (PIN)</Link>
                    {tablesOpen(t) && <Link className="tp-btn secondary" to={`/join/${t.id}?as=table`}>Table (PIN)</Link>}
                    <Link className="tp-btn secondary" to="/login">Owner</Link>
                  </span>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
