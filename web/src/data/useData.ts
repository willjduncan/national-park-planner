import { createContext, useContext } from 'react';
import type { dataFor } from './content';

export type SiteData = ReturnType<typeof dataFor> & {
  /** Whether something may still arrive that was added since the site was built. */
  loading: boolean;
};

export const DataContext = createContext<SiteData | null>(null);

/** Parks, hikes and photos, with the owner's history. Changes if the API has something newer. */
export function useData(): SiteData {
  const data = useContext(DataContext);
  if (!data) throw new Error('useData needs a DataProvider above it');
  return data;
}
