import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { GroupMembership, Poll } from '../api/types';
import { needsMyVote } from '../domain/poll';
import { useActiveGroup } from './activeGroup';

/**
 * Punkt am Reiter „Termine“ (Phase 6, AP-3): eine offene Umfrage der aktiven Gruppe wartet
 * auf die eigene Stimme. Neu geprüft bei jedem Seitenwechsel; ohne Netz bleibt er aus.
 */
export function usePollDot(groups: readonly GroupMembership[], enabled: boolean, pathname: string): boolean {
  const [group] = useActiveGroup(groups);
  const [dot, setDot] = useState(false);
  const gid = enabled ? group?.id : undefined;

  useEffect(() => {
    if (!gid) {
      setDot(false);
      return;
    }
    let active = true;
    api<Poll[]>(`/groups/${gid}/polls`)
      .then((polls) => active && setDot(Array.isArray(polls) && polls.some(needsMyVote)))
      .catch(() => active && setDot(false));
    return () => {
      active = false;
    };
  }, [gid, pathname]);

  return dot;
}
