import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { Poll } from '../api/types';
import { needsMyVote } from '../domain/poll';

/**
 * Punkt am Reiter „Termine“ (Phase 6, AP-3): eine offene Umfrage in einer der eigenen Gruppen
 * wartet auf die eigene Stimme (T20). Neu geprüft bei jedem Seitenwechsel; ohne Netz bleibt er aus.
 */
export function usePollDot(enabled: boolean, pathname: string): boolean {
  const [dot, setDot] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setDot(false);
      return;
    }
    let active = true;
    api<Poll[]>('/me/polls')
      .then((polls) => active && setDot(Array.isArray(polls) && polls.some(needsMyVote)))
      .catch(() => active && setDot(false));
    return () => {
      active = false;
    };
  }, [enabled, pathname]);

  return dot;
}
