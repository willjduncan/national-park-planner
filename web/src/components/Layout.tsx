import { NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { countryPath } from '../lib/countryUrl';
import { useCountry } from '../lib/useCountry';
import { CountrySwitch } from './CountrySwitch';
import { SiteFooter } from './SiteFooter';
import { UnsavedGuard } from './UnsavedGuard';

export function Layout() {
  const { code } = useCountry();
  const { pathname } = useLocation();
  return (
    <>
      <header className="site-header">
        <NavLink to={countryPath('/', code)} className="brand">
          <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
            <path d="M2 27 12 9l5 9 4-6 9 15Z" fill="currentColor" />
          </svg>
          <span className="brand__name">National Park Planner</span>
        </NavLink>
        <nav className="site-nav">
          <CountrySwitch />
          <NavLink to={countryPath('/', code)} end>Parks</NavLink>
          <NavLink to={countryPath('/hikes', code)}>Hikes</NavLink>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
      {/* The home page fills the window, so it has the footer in its side panel. */}
      {pathname !== '/' && <SiteFooter />}
      <UnsavedGuard />
      <ScrollRestoration />
    </>
  );
}
