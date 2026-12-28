import { useLocation } from 'react-router-dom';
import { useAccount } from '../data/useAccount';
import { signInUrl, signOutUrl } from '../lib/account';

export function SiteFooter() {
  const { account } = useAccount();
  const { pathname, search } = useLocation();
  return (
    <footer className="site-footer">
      {import.meta.env.DEV ? (
        // Azure Static Web Apps runs the sign-in, so `npm run dev` doesn't have it.
        <span>Sign-in only works on the deployed site.</span>
      ) : account.status === 'signed-out' ? (
        <a href={signInUrl(pathname + search)}>Sign in</a>
      ) : (
        <>
          <span>
            Signed in as {account.name}.
            {account.status === 'unavailable' && " Editing isn't available right now."}
            {account.status === 'unlinked' && (
              <> This account isn't linked to a profile, so it can't edit. Sign-in ID: <code>{account.id}</code></>
            )}
          </span>{' '}
          <a href={signOutUrl}>Sign out</a>
        </>
      )}
    </footer>
  );
}
