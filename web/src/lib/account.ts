import type { Outing, Profile, Visit } from './profile';

/** Who is signed in, and whether they can edit. Most readers are signed out. */
export type Account =
  | { status: 'signed-out' }
  | { status: 'linked'; name: string; profile: Profile }
  /** Signed in, but the sign-in doesn't belong to a profile here. */
  | { status: 'unlinked'; name: string; id: string }
  /** Signed in, but the API can't be reached. */
  | { status: 'unavailable'; name: string };

/** What can be edited on a visit or an outing. */
export interface Editable {
  notes?: string;
  rating?: number;
}

export type SaveResult =
  | { status: 'saved'; current: Editable }
  /** It was changed somewhere else since the page loaded. */
  | { status: 'conflict'; current: Editable }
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

/** @param before what the person saw when they started editing */
export async function saveEdit(kind: 'visits' | 'outings', id: string, before: Editable, after: Editable): Promise<SaveResult> {
  try {
    const res = await fetch(`/api/me/${kind}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...after, before }),
    });
    if (res.status === 401) return { status: 'signed-out' };
    const body = await res.json();
    if (res.ok) return { status: 'saved', current: body };
    if (res.status === 409) return { status: 'conflict', current: body.current };
    return { status: 'failed', message: body.error ?? "That didn't save." };
  } catch {
    return { status: 'failed', message: "That didn't save. Check your connection and try again." };
  }
}

const replaceEditable = <T extends Visit | Outing>(record: T, { notes, rating }: Editable): T => ({ ...record, notes, rating });

/** The profile with one edit made, to show it without loading everything again. */
export function withEdit(profile: Profile, kind: 'visits' | 'outings', id: string, edit: Editable): Profile {
  return kind === 'visits'
    ? { ...profile, visits: profile.visits.map((v) => (v.place === id ? replaceEditable(v, edit) : v)) }
    : { ...profile, outings: profile.outings.map((o) => (o.id === id ? replaceEditable(o, edit) : o)) };
}

/** Comes back to `path` afterwards. */
export const signInUrl = (path: string) =>
  `/.auth/login/github?post_login_redirect_uri=${encodeURIComponent(new URL(path, window.location.origin).href)}`;
export const signOutUrl = '/.auth/logout?post_logout_redirect_uri=/';
