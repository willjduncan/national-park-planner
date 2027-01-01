import { startTransition, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  loadAccount, saveCover, saveExcursion, saveOuting, savePhoto, savePlacedTip, saveRanking, saveTip, saveVisit, uploadPhoto,
  withCover, withNewPhoto, withOuting, withPhoto, withRanking, withVisit, type Account,
} from '../lib/account';
import { fetchNewerExcursions, withExcursion } from '../lib/excursions';
import { fetchNewerProfile } from '../lib/fetchProfile';
import { fetchNewerTips, withTip } from '../lib/tips';
import { countryOfPlace, dataFor, savedExcursions, savedProfile, savedTips } from './content';
import { AccountContext, type AccountState } from './useAccount';
import { DataContext } from './useData';

/** Shows the copy saved at build time right away, then anything newer from the API. */
export function DataProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [profile, setProfile] = useState(savedProfile);
  const [account, setAccount] = useState<Account>({ status: 'signed-out' });
  const [tips, setTips] = useState(savedTips);
  const [excursions, setExcursions] = useState(savedExcursions);
  /** Whether something may still arrive that was added since the site was built. */
  const [loading, setLoading] = useState(true);
  const data = useMemo(() => ({ ...dataFor(profile, tips, excursions), loading }), [profile, tips, excursions, loading]);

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
    const listed = fetchNewerExcursions(savedExcursions, { signal }).then((newer) => {
      if (signal.aborted) return;
      startTransition(() => {
        if (newer && !own) setExcursions(newer);
        setLoading(false);
      });
    });
    void loadAccount(signal).then(async (loaded) => {
      const isOwner = loaded.status === 'linked' && loaded.profile.handle === savedProfile.handle;
      const latest: RequestInit = { signal, cache: 'no-store' };
      const [newerTips, newerExcursions] = isOwner
        ? await Promise.all([fetchNewerTips(savedTips, latest), fetchNewerExcursions(savedExcursions, latest), listed])
        : [null, null];
      if (signal.aborted) return;
      own = isOwner;
      startTransition(() => {
        if (loaded.status === 'linked' && own) setProfile(loaded.profile);
        if (newerTips) setTips(newerTips);
        if (newerExcursions) setExcursions(newerExcursions);
        setAccount(loaded);
      });
    });
    return () => controller.abort();
  }, []);

  const accountState = useMemo<AccountState>(
    () => ({
      account,
      canEdit: account.status === 'linked' && account.profile.handle === savedProfile.handle,
      async saveVisit(place, before, after) {
        const result = await saveVisit(place, before, after);
        if (result.status === 'saved') setProfile((p) => withVisit(p, place, result.current, countryOfPlace));
        return result;
      },
      async saveOuting(id, before, after) {
        const result = await saveOuting(id, before, after);
        if (result.status === 'saved') setProfile((p) => withOuting(p, id, result.current, countryOfPlace));
        return result;
      },
      async saveRanking(country, before, after) {
        const result = await saveRanking(country, before, after);
        if (result.status === 'saved' && result.current) setProfile((p) => withRanking(p, result.current!));
        return result;
      },
      async addPhoto(...upload) {
        const result = await uploadPhoto(...upload);
        if (result.status === 'saved' && result.current) setProfile((p) => withNewPhoto(p, result.current!));
        return result;
      },
      async savePhoto(id, before, after) {
        const result = await savePhoto(id, before, after);
        if (result.status === 'saved') setProfile((p) => withPhoto(p, id, result.current));
        return result;
      },
      async saveCover(of, before, after) {
        const result = await saveCover(of, before, after);
        if (result.status === 'saved') setProfile((p) => withCover(p, of, after));
        return result;
      },
      async saveExcursion(slug, before, after) {
        const result = await saveExcursion(slug, before, after);
        if (result.status === 'saved') setExcursions((e) => withExcursion(e, slug, result.current));
        return result;
      },
      saveTip: (id, before, after) =>
        savePlacedTip(
          async (slug, was, now) => {
            const result = await saveTip(slug, id, was, now);
            if (result.status === 'saved') setTips((t) => withTip(t, slug, id, result.current));
            return result;
          },
          before,
          after,
        ),
    }),
    [account],
  );

  return (
    <AccountContext value={accountState}>
      <DataContext value={data}>{children}</DataContext>
    </AccountContext>
  );
}
