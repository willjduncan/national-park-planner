import { useEffect, useState } from 'react';

export interface ParkAlert {
  title: string;
  description: string;
  category: string;
  url: string | null;
}

export interface DailyForecast {
  date: string;
  highF: number;
  lowF: number;
  precipitationChance: number | null;
  windMaxMph: number | null;
  weatherCode: number;
}

export interface Conditions {
  place: string;
  /** Null when they couldn't be loaded, which is not the same as having none. */
  alerts: ParkAlert[] | null;
  forecast: DailyForecast[];
  fetchedAt: string;
}

export type ConditionsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: Conditions };

// Reuse responses for the session so moving between parks doesn't refetch.
const cache = new Map<string, Conditions>();

export function useConditions(place: string): ConditionsState {
  const cached = cache.get(place);
  const [state, setState] = useState<{ place: string; value: ConditionsState }>({
    place,
    value: cached ? { status: 'ready', data: cached } : { status: 'loading' },
  });

  useEffect(() => {
    if (cache.has(place)) return;
    const controller = new AbortController();
    fetch(`/api/conditions/${place}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`The conditions service answered ${res.status}.`);
        const data = (await res.json()) as Conditions;
        cache.set(place, data);
        setState({ place, value: { status: 'ready', data } });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : 'Something went wrong.';
        setState({ place, value: { status: 'error', message } });
      });
    return () => controller.abort();
  }, [place]);

  // When the place changes, the stored state belongs to the previous one until the fetch lands.
  if (state.place !== place) {
    const hit = cache.get(place);
    return hit ? { status: 'ready', data: hit } : { status: 'loading' };
  }
  return state.value;
}
