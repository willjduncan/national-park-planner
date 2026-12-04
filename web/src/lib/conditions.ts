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
  parkCode: string;
  alerts: ParkAlert[];
  forecast: DailyForecast[];
  fetchedAt: string;
}

export type ConditionsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: Conditions };

// Reuse responses for the session so moving between parks doesn't refetch.
const cache = new Map<string, Conditions>();

export function useConditions(parkCode: string): ConditionsState {
  const cached = cache.get(parkCode);
  const [state, setState] = useState<{ code: string; value: ConditionsState }>({
    code: parkCode,
    value: cached ? { status: 'ready', data: cached } : { status: 'loading' },
  });

  useEffect(() => {
    if (cache.has(parkCode)) return;
    const controller = new AbortController();
    fetch(`/api/conditions/${parkCode}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`The conditions service answered ${res.status}.`);
        const data = (await res.json()) as Conditions;
        cache.set(parkCode, data);
        setState({ code: parkCode, value: { status: 'ready', data } });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : 'Something went wrong.';
        setState({ code: parkCode, value: { status: 'error', message } });
      });
    return () => controller.abort();
  }, [parkCode]);

  // When parkCode changes, the stored state belongs to the previous park until the fetch lands.
  if (state.code !== parkCode) {
    const hit = cache.get(parkCode);
    return hit ? { status: 'ready', data: hit } : { status: 'loading' };
  }
  return state.value;
}
