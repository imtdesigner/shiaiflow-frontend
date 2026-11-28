// Court screen phases (owner, 2026-11-28): the manager's buttons in Manage
// switch what every court screen of the tournament shows over the fights.
// Only the court screens (and a thin band on the public page) follow them;
// nothing else in the tournament depends on the phase. Start tournament is
// the existing start and clears the phase.

export const WARMUP_END_SECONDS = 120;

/** In the order of the day; `start` marks where the Start tournament button sits. */
export const SCREEN_PHASES = [
  { key: 'registration', button: 'Registration / warmup', title: 'Registration / warmup' },
  { key: 'warmup_end', button: 'End warmup (2 min)', title: 'End your warmup!' },
  { key: 'opening', button: 'Opening ceremony', title: 'Opening ceremony' },
  { key: 'start' },
  { key: 'break', button: 'Break', title: 'Break' },
  { key: 'finished', button: 'Finished', title: 'All fights finished', sub: 'Awarding ceremony soon' },
  { key: 'awarding', button: 'Awarding ceremony', title: 'Awarding ceremony' },
  { key: 'closing', button: 'Closing ceremony', title: 'Closing ceremony' },
];

export const phaseInfo = (key) => SCREEN_PHASES.find((p) => p.key === key && key !== 'start') ?? null;

/**
 * What the court screens show: the phase the manager switched on; with none,
 * Registration / warmup before the start and the fights once it runs.
 */
export function screenPhase(tournament) {
  if (!tournament) return null;
  if (tournament.screen_phase) return tournament.screen_phase;
  return tournament.status === 'running' || tournament.status === 'finished' ? null : 'registration';
}

/** Seconds left of the End warmup countdown (0 = over), from when the phase was switched on. */
export function warmupLeft(startedAtMs, nowMs, total = WARMUP_END_SECONDS) {
  if (!Number.isFinite(startedAtMs)) return total;
  return Math.max(0, Math.min(total, Math.ceil(total - (nowMs - startedAtMs) / 1000)));
}

/** 125 → "2:05" */
export const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Every fight of the tournament done (Manage offers the Finished screen). */
export function allFightsDone(fights) {
  return fights.length > 0 && fights.every((f) => f.status === 'finished' || f.status === 'cancelled');
}
