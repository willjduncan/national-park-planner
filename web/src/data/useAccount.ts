import { createContext, useContext } from 'react';
import type { Account, Editable, SaveResult } from '../lib/account';

export interface AccountState {
  account: Account;
  /** Whether the history on the page belongs to the person signed in. */
  canEdit: boolean;
  /** Saves an edit, and shows it on the page. */
  save: (kind: 'visits' | 'outings', id: string, before: Editable, after: Editable) => Promise<SaveResult>;
}

export const AccountContext = createContext<AccountState | null>(null);

export function useAccount(): AccountState {
  const state = useContext(AccountContext);
  if (!state) throw new Error('useAccount needs a DataProvider above it');
  return state;
}
