import { useEffect, useRef } from 'react';
import { subscribeFights } from './runApi';

/**
 * Live changes of a tournament (owner's test 2026-11-29: a court screen was
 * ~20 s late). One subscription per tournament for the life of the page: the
 * handler is read through a ref, so reloading data never tears the channel
 * down and re-joins it (broadcasts sent in that gap were lost). `tables` is
 * the set of changed tables; '*' = reconnected, refetch everything.
 */
export function useRunChannel(tournamentId, onChange, wait = 250, enabled = true) {
  const ref = useRef(onChange);
  useEffect(() => { ref.current = onChange; });
  useEffect(() => (tournamentId && enabled
    ? subscribeFights(tournamentId, (tables) => ref.current(tables), wait)
    : undefined), [tournamentId, wait, enabled]);
}
