import { useEffect, useState } from 'react';
import type { ManagerEventsData } from '../types';

const eventsCache = new Map<string, ManagerEventsData>();

export function useManagerEvents(
  managerEventsPath?: string,
  versionKey?: string,
): {
  managerEvents: ManagerEventsData | null;
  loadingEvents: boolean;
} {
  const cacheKey = managerEventsPath ? `${managerEventsPath}::${versionKey ?? ''}` : '';
  const [managerEvents, setManagerEvents] = useState<ManagerEventsData | null>(() =>
    cacheKey ? (eventsCache.get(cacheKey) ?? null) : null,
  );
  const [loadingEvents, setLoadingEvents] = useState(false);

  useEffect(() => {
    if (!managerEventsPath) {
      setManagerEvents(null);
      setLoadingEvents(false);
      return;
    }

    const cached = eventsCache.get(cacheKey);
    if (cached) {
      setManagerEvents(cached);
      setLoadingEvents(false);
      return;
    }

    let active = true;
    setLoadingEvents(true);
    const url = `${import.meta.env.BASE_URL}${managerEventsPath}`;

    fetch(url, { cache: 'no-cache' })
      .then((res) => (res.ok ? (res.json() as Promise<ManagerEventsData>) : null))
      .then((data) => {
        if (!active) return;
        if (data && data.events && typeof data.events === 'object') {
          eventsCache.set(cacheKey, data);
          setManagerEvents(data);
        } else {
          setManagerEvents(null);
        }
        setLoadingEvents(false);
      })
      .catch(() => {
        if (!active) return;
        setManagerEvents(null);
        setLoadingEvents(false);
      });

    return () => {
      active = false;
    };
  }, [managerEventsPath, cacheKey]);

  return { managerEvents, loadingEvents };
}
