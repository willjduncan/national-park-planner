import { createContext, useContext } from 'react';
import type { Account, Cover, Covered, PhotoSpot, SaveResult, uploadPhoto } from '../lib/account';
import type { ExcursionContent } from '../lib/excursions';
import type { OutingContent } from '../lib/outings';
import type { Ranking } from '../lib/ranking';
import type { PlacedTip } from '../lib/tips';
import type { VisitContent } from '../lib/visits';

/** Saves an edit, and shows it on the page. No `before` adds the record, and no `after` removes it. */
type Save<T> = (before: T | null, after: T | null) => Promise<SaveResult<T | null>>;

export interface AccountState {
  account: Account;
  /** Whether this is the site's owner, whose history the pages show. Only they can edit what's shared too, such as tips. */
  canEdit: boolean;
  saveVisit: (place: string, ...edit: Parameters<Save<VisitContent>>) => ReturnType<Save<VisitContent>>;
  /** Also adds the year to the visit to its park. */
  saveOuting: (id: string, ...edit: Parameters<Save<OutingContent>>) => ReturnType<Save<OutingContent>>;
  /** The order of every park they've been to in a country, by its code. */
  saveRanking: (country: string, before: Ranking, after: Ranking) => Promise<SaveResult<Ranking | null>>;
  addPhoto: typeof uploadPhoto;
  /** Moves a photo, or removes it with no `after`. */
  savePhoto: (id: string, before: PhotoSpot, after: PhotoSpot | null) => Promise<SaveResult<PhotoSpot | null>>;
  saveCover: (of: Covered, before: Cover, after: Cover) => Promise<SaveResult<Cover | null>>;
  /** A hike or anything else that's listed, by its slug. */
  saveExcursion: (slug: string, ...edit: Parameters<Save<ExcursionContent>>) => ReturnType<Save<ExcursionContent>>;
  /** A tip or link on a park or excursion. It can move from one to the other. */
  saveTip: (id: string, ...edit: Parameters<Save<PlacedTip>>) => ReturnType<Save<PlacedTip>>;
}

export const AccountContext = createContext<AccountState | null>(null);

export function useAccount(): AccountState {
  const state = useContext(AccountContext);
  if (!state) throw new Error('useAccount needs a DataProvider above it');
  return state;
}
