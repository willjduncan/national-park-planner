import { NavLink, Outlet, ScrollRestoration } from 'react-router-dom';
import { countryPath } from '../lib/countryUrl';
import { useCountry } from '../lib/useCountry';
import { CountrySwitch } from './CountrySwitch';

export function Layout() {
  const { code } = useCountry();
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
      <ScrollRestoration />
    </>
  );
}
