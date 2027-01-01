import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAccount } from '../data/useAccount';
import { signInUrl } from '../lib/account';

/** A page that only the owner can use. Anyone else is told so, and can sign in. */
export function OwnerOnly({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  const { canEdit } = useAccount();
  const { pathname, search } = useLocation();
  return (
    <div className="page page--narrow">
      <h1>{title}</h1>
      {canEdit ? children : <p>Only the site's owner can do this. If that's you, <a href={signInUrl(pathname + search)}>sign in</a>.</p>}
    </div>
  );
}
