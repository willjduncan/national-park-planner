import { createContext, useContext } from 'react';
import type { Account, SaveResult } from '../lib/account';
import type { OutingContent } from '../lib/outings';
import type { PlacedTip } from '../lib/tips';
import type { VisitContent } from '../lib/visits';

/** Saves an edit, and shows it on the page. No `before` adds the record, and no `after` removes it. */
type Save<T> = (before: T | null, after: T | null) => Promise<SaveResult<T | null>>;

export interface AccountState {
  account: Account;
  /** Whether this is the site's owner, whose history the pages show. Only they can edit the shared tips too. */
  canEdit: boolean;
  saveVisit: (place: string, ...edit: Parameters<Save<VisitContent>>) => ReturnType<Save<VisitContent>>;
  /** Also adds the year to the visit to its park. */
  saveOuting: (id: string, ...edit: Parameters<Save<OutingContent>>) => ReturnType<Save<OutingContent>>;
  /** A tip or link on a park or excursion. It can move from one to the other. */
  saveTip: (id: string, ...edit: Parameters<Save<PlacedTip>>) => ReturnType<Save<PlacedTip>>;
}

export const AccountContext = createContext<AccountState | null>(null);

export function useAccount(): AccountState {
  const state = useContext(AccountContext);
  if (!state) throw new Error('useAccount needs a DataProvider above it');
  return state;
}
