import { startTransition, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadAccount, saveEdit, saveTipEdit, withEdit, type Account } from '../lib/account';
import { fetchNewerProfile } from '../lib/fetchProfile';
import { fetchNewerTips, withTip } from '../lib/tips';
import { dataFor, savedTips, savedProfile } from './content';
import { AccountContext, type AccountState } from './useAccount';
import { DataContext } from './useData';

/** Shows the copy saved at build time right away, then anything newer from the API. */
export function DataProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [profile, setProfile] = useState(savedProfile);
  const [account, setAccount] = useState<Account>({ status: 'signed-out' });
  const [tips, setTips] = useState(savedTips);
  const data = useMemo(() => dataFor(profile, tips), [profile, tips]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // What the public sees can be a minute old. Once the owner's own copies are here, ignore it.
    let own = false;
    void fetchNewerProfile(savedProfile, signal).then((newer) => {
      if (newer && !own) startTransition(() => setProfile(newer));
    });
    void fetchNewerTips(savedTips, { signal }).then((newer) => {
      if (newer && !own) startTransition(() => setTips(newer));
    });
    void loadAccount(signal).then(async (loaded) => {
      const isOwner = loaded.status === 'linked' && loaded.profile.handle === savedProfile.handle;
      const newerTips = isOwner ? await fetchNewerTips(savedTips, { signal, cache: 'no-store' }) : null;
      if (signal.aborted) return;
      own = isOwner;
      startTransition(() => {
        if (loaded.status === 'linked' && own) setProfile(loaded.profile);
        if (newerTips) setTips(newerTips);
        setAccount(loaded);
      });
    });
    return () => controller.abort();
  }, []);

  const save = useCallback<AccountState['save']>(async (kind, id, before, after) => {
    const result = await saveEdit(kind, id, before, after);
    if (result.status === 'saved') setProfile((p) => withEdit(p, kind, id, result.reply));
    return result;
  }, []);

  const saveTip = useCallback<AccountState['saveTip']>(async (slug, id, before, after) => {
    const result = await saveTipEdit(slug, id, before, after);
    if (result.status === 'saved') setTips((t) => withTip(t, slug, id, result.reply.tip ?? null));
    return result;
  }, []);

  const accountState = useMemo<AccountState>(
    () => ({ account, save, saveTip, canEdit: account.status === 'linked' && account.profile.handle === savedProfile.handle }),
    [account, save, saveTip],
  );

  return (
    <AccountContext value={accountState}>
      <DataContext value={data}>{children}</DataContext>
    </AccountContext>
  );
}
