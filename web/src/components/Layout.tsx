import { NavLink, Outlet, ScrollRestoration } from 'react-router-dom';

export function Layout() {
  return (
    <>
      <header className="site-header">
        <NavLink to="/" className="brand">
          <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
            <path d="M2 27 12 9l5 9 4-6 9 15Z" fill="currentColor" />
          </svg>
          National Park Planner
        </NavLink>
        <nav className="site-nav">
          <NavLink to="/" end>Parks</NavLink>
          <NavLink to="/hikes">Hikes</NavLink>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
      <ScrollRestoration />
    </>
  );
}
