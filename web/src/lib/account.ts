import { countrySlug, isCountrySlug, placeOf } from './countries';
import type { ExcursionContent } from './excursions';
import type { OutingContent } from './outings';
import { byTime, type Profile, type ProfilePhoto } from './profile';
import type { Ranking } from './ranking';
import type { PlacedTip, TipContent } from './tips';
import type { VisitContent } from './visits';

/** Who is signed in, and whether they can edit. Most readers are signed out. */
export type Account =
  | { status: 'signed-out' }
  | { status: 'linked'; name: string; profile: Profile }
  /** Signed in, but the sign-in doesn't belong to a profile here. */
  | { status: 'unlinked'; name: string; id: string }
  /** Signed in, but the API can't be reached. */
  | { status: 'unavailable'; name: string };

/** `T` is what was edited, as it is now. */
export type SaveResult<T> = { status: 'saved'; current: T } | SaveProblem<T>;
export type SaveProblem<T> =
  /** It was changed somewhere else since the page loaded. */
  | { status: 'conflict'; current: T }
  | { status: 'signed-out' }
  | { status: 'failed'; message: string };

const signedOut: Account = { status: 'signed-out' };

/** Static Web Apps answers /.auth/me. Elsewhere, such as in `npm run dev`, everyone is signed out. */
export async function loadAccount(signal?: AbortSignal): Promise<Account> {
  let name: string;
  try {
    const { clientPrincipal } = await (await fetch('/.auth/me', { signal })).json();
    if (!clientPrincipal) return signedOut;
    name = clientPrincipal.userDetails;
  } catch {
    return signedOut;
  }
  try {
    const res = await fetch('/api/me', { signal });
    if (res.status === 401) return signedOut;
    const body = await res.json();
    if (res.ok) return { status: 'linked', name, profile: body };
    if (res.status === 403 && body.id) return { status: 'unlinked', name, id: body.id };
  } catch {
    // Reported as unavailable.
  }
  return { status: 'unavailable', name };
}

/**
 * Adds something (no before), changes it, or removes it (no after). It says what it replaces,
 * so that it can't undo a change the person never saw.
 */
const put = <T>(path: string, before: T | null, after: T | null) => send<T>(path, 'application/json', JSON.stringify({ before, after }));

async function send<T>(path: string, type: string, body: BodyInit): Promise<SaveResult<T | null>> {
  try {
    const res = await fetch(path, { method: 'PUT', headers: { 'Content-Type': type }, body });
    if (res.status === 401) return { status: 'signed-out' };
    const reply = await res.json();
    // The API leaves out empty fields, so something that's gone arrives as undefined.
    if (res.ok) return { status: 'saved', current: reply.current ?? null };
    if (res.status === 409) return { status: 'conflict', current: reply.current ?? null };
    return { status: 'failed', message: reply.error ?? "That didn't save." };
  } catch {
    return { status: 'failed', message: "That didn't save. Check your connection and try again." };
  }
}

export const saveVisit = (place: string, before: VisitContent | null, after: VisitContent | null) =>
  put(`/api/me/visits/${encodeURIComponent(place)}`, before, after);

export const saveOuting = (id: string, before: OutingContent | null, after: OutingContent | null) =>
  put(`/api/me/outings/${encodeURIComponent(id)}`, before, after);

/** Saves the order of every park they've been to in one country. */
export async function saveRanking(country: string, before: Ranking, after: Ranking): Promise<SaveResult<Ranking | null>> {
  const result = await put(`/api/me/ranking/${countrySlug(country)}`, { places: before }, { places: after });
  return 'current' in result ? { ...result, current: result.current?.places ?? null } : result;
}

/** Where a photo belongs: to an outing, or just to the park. Outside the parks, the place is the country's slug, and there's always an outing. */
export type PhotoSpot = { place: string; outing?: string };

/** @param id made up by the page, so that sending a photo twice adds it once */
export const uploadPhoto = (id: string, file: Blob, details: PhotoSpot & { takenAt?: string; name: string }) =>
  send<ProfilePhoto>(`/api/me/photos/${id}/file?${new URLSearchParams(Object.entries(details).filter(([, v]) => v))}`, 'image/jpeg', file);

export const savePhoto = (id: string, before: PhotoSpot, after: PhotoSpot | null) => put(`/api/me/photos/${id}`, before, after);

/** What a cover can be for. */
export type Covered = { visit: string } | { outing: string };
export type Cover = { photo?: string };

export const saveCover = (of: Covered, before: Cover, after: Cover) =>
  put('visit' in of ? `/api/me/visits/${encodeURIComponent(of.visit)}/cover` : `/api/me/outings/${of.outing}/cover`, before, after);

export const saveExcursion = (slug: string, before: ExcursionContent | null, after: ExcursionContent | null) =>
  put(`/api/excursions/${encodeURIComponent(slug)}`, before, after);

export const saveTip = (slug: string, id: string, before: TipContent | null, after: TipContent | null) =>
  put(`/api/tips/${encodeURIComponent(slug)}/${id}`, before, after);

type EditTip = (slug: string, before: TipContent | null, after: TipContent | null) => Promise<SaveResult<TipContent | null>>;

/** Saves a tip, which may move between a park and one of its excursions. A move adds it there first, so a failure never loses it. */
export async function savePlacedTip(edit: EditTip, before: PlacedTip | null, after: PlacedTip | null): Promise<SaveResult<PlacedTip | null>> {
  const from = before && split(before);
  const to = after && split(after);
  if (!from || !to || from.slug === to.slug) {
    const slug = (to ?? from)!.slug;
    return placed(slug, await edit(slug, from?.tip ?? null, to?.tip ?? null));
  }

  let added = await edit(to.slug, null, to.tip);
  // It has this id, so it's this tip, from an earlier try that only got halfway.
  if (added.status === 'conflict') added = await edit(to.slug, added.current, to.tip);
  if (added.status !== 'saved') return placed(to.slug, added);

  const removed = await edit(from.slug, from.tip, null);
  if (removed.status === 'failed') return { status: 'failed', message: "It's been copied, but it's still here too. Save again to finish moving it." };
  return removed.status === 'saved' ? placed(to.slug, added) : placed(from.slug, removed);
}

const split = ({ slug, ...tip }: PlacedTip) => ({ slug, tip });

function placed(slug: string, result: SaveResult<TipContent | null>): SaveResult<PlacedTip | null> {
  return 'current' in result ? { ...result, current: result.current && { slug, ...result.current } } : result;
}

/*
 * The profile with one edit made, to show it without loading everything again.
 * They match what the API does (api/src/Api/Services/TableProfileStore.cs).
 */

/** @param countryOf the country of a park, by its slug. A new visit is ranked last there. */
export function withVisit(profile: Profile, place: string, content: VisitContent | null, countryOf: (place: string) => string | undefined): Profile {
  const others = profile.visits.filter((v) => v.place !== place);
  if (!content) return { ...profile, visits: others };
  const old = profile.visits.find((v) => v.place === place);
  const rank = old?.rank ?? Math.max(0, ...others.filter((v) => countryOf(v.place) === countryOf(place)).map((v) => v.rank)) + 1;
  return { ...profile, visits: [...others, { place, rank, coverPhotoId: old?.coverPhotoId, ...content }] };
}

/** Also adds the year to the visit to its park, or the visit if it's the first. There are no visits outside the parks. */
export function withOuting(profile: Profile, id: string, content: OutingContent | null, countryOf: (place: string) => string | undefined): Profile {
  const old = profile.outings.find((o) => o.id === id);
  const others = profile.outings.filter((o) => o.id !== id);
  if (!content) return { ...profile, outings: others };
  const next = { ...profile, outings: [...others, { id, coverPhotoId: old?.coverPhotoId, ...content }] };
  const place = placeOf(content.excursion);
  if (isCountrySlug(place)) return next;
  const visit = profile.visits.find((v) => v.place === place);
  if (content.year === old?.year || visit?.years.includes(content.year)) return next;
  const years = [...(visit?.years ?? []), content.year].sort((a, b) => a - b);
  return withVisit(next, place, { years, notes: visit?.notes }, countryOf);
}

/** The parks that aren't in `ranking`, such as another country's, keep their rank. */
export function withRanking(profile: Profile, ranking: Ranking): Profile {
  const ranks = new Map(ranking.flatMap((group, i) => group.map((place) => [place, i + 1])));
  return { ...profile, visits: profile.visits.map((v) => ({ ...v, rank: ranks.get(v.place) ?? v.rank })) };
}

export const withNewPhoto = (profile: Profile, photo: ProfilePhoto): Profile => ({
  ...profile,
  photos: [...profile.photos.filter((p) => p.id !== photo.id), photo].sort(byTime),
});

/** Moves a photo, or removes it. It stops being the cover of anything it no longer belongs to. */
export function withPhoto(profile: Profile, id: string, spot: PhotoSpot | null): Profile {
  const uncover = <T extends { coverPhotoId?: string }>(x: T, stays: boolean): T => (x.coverPhotoId === id && !stays ? { ...x, coverPhotoId: undefined } : x);
  return {
    ...profile,
    visits: profile.visits.map((v) => uncover(v, v.place === spot?.place)),
    outings: profile.outings.map((o) => uncover(o, o.id === spot?.outing)),
    photos: profile.photos.flatMap((p) => (p.id !== id ? [p] : spot ? [{ ...p, place: spot.place, outing: spot.outing }] : [])),
  };
}

export const withCover = (profile: Profile, of: Covered, { photo }: Cover): Profile =>
  'visit' in of
    ? { ...profile, visits: profile.visits.map((v) => (v.place === of.visit ? { ...v, coverPhotoId: photo } : v)) }
    : { ...profile, outings: profile.outings.map((o) => (o.id === of.outing ? { ...o, coverPhotoId: photo } : o)) };

/** Comes back to `path` afterwards. */
export const signInUrl = (path: string) =>
  `/.auth/login/github?post_login_redirect_uri=${encodeURIComponent(new URL(path, window.location.origin).href)}`;
export const signOutUrl = '/.auth/logout?post_logout_redirect_uri=/';
