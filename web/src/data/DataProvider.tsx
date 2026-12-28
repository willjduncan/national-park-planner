import { startTransition, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadAccount, saveEdit, withEdit, type Account } from '../lib/account';
import { fetchNewerProfile } from '../lib/fetchProfile';
import { dataFor, savedProfile } from './content';
import { AccountContext, type AccountState } from './useAccount';
import { DataContext } from './useData';

/** Shows the copy saved at build time right away, then anything newer from the API. */
export function DataProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [profile, setProfile] = useState(savedProfile);
  const [account, setAccount] = useState<Account>({ status: 'signed-out' });
  const data = useMemo(() => dataFor(profile), [profile]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // The public profile can be a minute old. Once the owner's own copy is here, ignore it.
    let own = false;
    void fetchNewerProfile(savedProfile, signal).then((newer) => {
      if (newer && !own) startTransition(() => setProfile(newer));
    });
    void loadAccount(signal).then((loaded) => {
      if (signal.aborted) return;
      own = loaded.status === 'linked' && loaded.profile.handle === savedProfile.handle;
      startTransition(() => {
        if (loaded.status === 'linked' && own) setProfile(loaded.profile);
        setAccount(loaded);
      });
    });
    return () => controller.abort();
  }, []);

  const save = useCallback<AccountState['save']>(async (kind, id, before, after) => {
    const result = await saveEdit(kind, id, before, after);
    if (result.status === 'saved') setProfile((p) => withEdit(p, kind, id, result.current));
    return result;
  }, []);

  const accountState = useMemo<AccountState>(
    () => ({ account, save, canEdit: account.status === 'linked' && account.profile.handle === savedProfile.handle }),
    [account, save],
  );

  return (
    <AccountContext value={accountState}>
      <DataContext value={data}>{children}</DataContext>
    </AccountContext>
  );
}
