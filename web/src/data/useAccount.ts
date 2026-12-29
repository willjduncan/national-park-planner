import { createContext, useContext } from 'react';
import type { Account, Editable, SaveResult } from '../lib/account';
import type { GuideSection } from '../lib/guide';

export interface AccountState {
  account: Account;
  /** Whether this is the site's owner, whose history the pages show. Only they can edit the shared guides too. */
  canEdit: boolean;
  /** Saves an edit, and shows it on the page. */
  save: (kind: 'visits' | 'outings', id: string, before: Editable, after: Editable) => Promise<SaveResult<Editable>>;
  /** The same, for one section of a guide. No `before` adds it, and no `after` removes it. */
  saveGuide: (slug: string, before: GuideSection | null, after: GuideSection | null) => Promise<SaveResult<GuideSection | null>>;
}

export const AccountContext = createContext<AccountState | null>(null);

export function useAccount(): AccountState {
  const state = useContext(AccountContext);
  if (!state) throw new Error('useAccount needs a DataProvider above it');
  return state;
}
