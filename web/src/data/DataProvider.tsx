import { startTransition, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadAccount, saveEdit, saveGuideSection, withEdit, type Account } from '../lib/account';
import { fetchNewerProfile } from '../lib/fetchProfile';
import { fetchNewerGuides } from '../lib/guide';
import { dataFor, savedGuides, savedProfile } from './content';
import { AccountContext, type AccountState } from './useAccount';
import { DataContext } from './useData';

/** Shows the copy saved at build time right away, then anything newer from the API. */
export function DataProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [profile, setProfile] = useState(savedProfile);
  const [account, setAccount] = useState<Account>({ status: 'signed-out' });
  const [guides, setGuides] = useState(savedGuides);
  const data = useMemo(() => dataFor(profile, guides), [profile, guides]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // What the public sees can be a minute old. Once the owner's own copies are here, ignore it.
    let own = false;
    void fetchNewerProfile(savedProfile, signal).then((newer) => {
      if (newer && !own) startTransition(() => setProfile(newer));
    });
    void fetchNewerGuides(savedGuides, { signal }).then((newer) => {
      if (newer && !own) startTransition(() => setGuides(newer));
    });
    void loadAccount(signal).then(async (loaded) => {
      const isOwner = loaded.status === 'linked' && loaded.profile.handle === savedProfile.handle;
      const newerGuides = isOwner ? await fetchNewerGuides(savedGuides, { signal, cache: 'no-store' }) : null;
      if (signal.aborted) return;
      own = isOwner;
      startTransition(() => {
        if (loaded.status === 'linked' && own) setProfile(loaded.profile);
        if (newerGuides) setGuides(newerGuides);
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

  const saveGuide = useCallback<AccountState['saveGuide']>(async (slug, before, after) => {
    const result = await saveGuideSection(slug, before, after);
    if (result.status === 'saved') setGuides((g) => ({ ...g, [slug]: result.reply }));
    return result;
  }, []);

  const accountState = useMemo<AccountState>(
    () => ({ account, save, saveGuide, canEdit: account.status === 'linked' && account.profile.handle === savedProfile.handle }),
    [account, save, saveGuide],
  );

  return (
    <AccountContext value={accountState}>
      <DataContext value={data}>{children}</DataContext>
    </AccountContext>
  );
}
