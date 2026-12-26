import { startTransition, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchNewerProfile } from '../lib/fetchProfile';
import { dataFor, savedProfile } from './content';
import { DataContext } from './useData';

/** Shows the copy saved at build time right away, then anything newer from the API. */
export function DataProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [profile, setProfile] = useState(savedProfile);
  const data = useMemo(() => dataFor(profile), [profile]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchNewerProfile(savedProfile, controller.signal).then((newer) => {
      if (newer) startTransition(() => setProfile(newer));
    });
    return () => controller.abort();
  }, []);

  return <DataContext value={data}>{children}</DataContext>;
}
