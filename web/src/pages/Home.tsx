import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { regionsIn } from '../data/content';
import { SiteFooter } from '../components/SiteFooter';
import { Tips } from '../components/Tips';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { countryPath, withCountry } from '../lib/countryUrl';
import {
  filterPlaces,
  filtersFromParams,
  filtersToParams,
  type PlaceFilters,
  type PlaceSort,
  type VisitStatus,
} from '../lib/filterPlaces';
import { countrySlug } from '../lib/tips';
import { useCountry } from '../lib/useCountry';

// MapLibre is large; load it separately so park pages don't pay for it.
const ParkMap = lazy(() => import('../components/ParkMap').then((m) => ({ default: m.ParkMap })));

/** Links and tips for the whole country. Parks and hikes show them too, and lead here with #tips, which opens them. */
function CountryTipList({ code, name }: Readonly<{ code: string; name: string }>) {
  const { tipsFor } = useData();
  const { canEdit } = useAccount();
  const { hash } = useLocation();
  const [open, setOpen] = useState(hash === '#tips');
  const slug = countrySlug(code);
  const count = tipsFor(slug).length;
  if (!count && !canEdit) return null;
  return (
    <details id="tips" className="shared-tips explore__tips" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Links and tips for all of {name}{count > 0 && <span className="muted"> ({count})</span>}</summary>
      <Tips slug={slug} />
    </details>
  );
}

export function Home() {
  const country = useCountry();
  const { placesIn, thumbnailFor, visitedCountIn } = useData();
  const { canEdit } = useAccount();
  const places = useMemo(() => placesIn(country.code), [placesIn, country]);
  const regionLabel = country.regionLabel.toLowerCase();
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  const filters = useMemo(() => filtersFromParams(new URLSearchParams(key)), [key]);
  const shown = useMemo(() => filterPlaces(places, filters), [places, filters]);
  const [hovered, setHovered] = useState<string | null>(null);
  const navigate = useNavigate();

  const update = (patch: Partial<PlaceFilters>) =>
    setParams(withCountry(filtersToParams({ ...filters, ...patch }), country.code), { replace: true });

  return (
    <div className="explore">
      <aside className="explore__panel">
        <div className="explore__intro">
          <h1>The parks</h1>
          <p>
            <strong>{visitedCountIn(country.code)}</strong> of {places.length} national parks visited so far, ranked
            from favorite on down. Pick one from the list or the map.
          </p>
          {canEdit && visitedCountIn(country.code) > 1 && <p><Link to={countryPath('/ranking', country.code)}>Change the ranking</Link></p>}
        </div>

        <CountryTipList key={country.code} code={country.code} name={country.nameInText ?? country.name} />

        <div className="filters">
          <input
            type="search"
            placeholder={`Search parks or ${regionLabel}`}
            aria-label={`Search parks or ${regionLabel}`}
            value={filters.query}
            onChange={(e) => update({ query: e.target.value })}
          />
          <div className="segmented" role="group" aria-label="Visit status">
            {(
              [
                ['all', 'All'],
                ['visited', 'Visited'],
                ['not-visited', 'Not yet'],
              ] as [VisitStatus, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filters.status === value}
                onClick={() => update({ status: value })}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="filters__row">
            <select aria-label={country.regionLabel} value={filters.region} onChange={(e) => update({ region: e.target.value })}>
              <option value="">All {regionLabel}</option>
              {regionsIn(country.code).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select
              aria-label="Sort by"
              value={filters.sort}
              onChange={(e) => update({ sort: e.target.value as PlaceSort })}
            >
              <option value="rank">My ranking</option>
              <option value="name">Name</option>
              <option value="established">Oldest first</option>
              <option value="size">Largest first</option>
            </select>
          </div>
        </div>

        <p className="explore__count" aria-live="polite">
          {shown.length === places.length ? `${shown.length} parks` : `${shown.length} of ${places.length} parks`}
        </p>

        <ol className="place-list">
          {shown.map((p) => (
            <li key={p.slug}>
              <Link
                to={`/places/${p.slug}`}
                className={`place-row${hovered === p.slug ? ' is-hovered' : ''}`}
                onMouseEnter={() => setHovered(p.slug)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(p.slug)}
                onBlur={() => setHovered(null)}
              >
                {thumbnailFor(p) ? (
                  <img className="place-row__thumb" src={thumbnailFor(p)} alt="" loading="lazy" />
                ) : (
                  <span className="place-row__thumb" />
                )}
                <span className="place-row__body">
                  <span className="place-row__name">{p.name}</span>
                  <span className="place-row__meta">{p.regions.join(', ')}</span>
                </span>
                {p.visited ? (
                  <span className="rank-badge" title="My ranking">#{p.rank}</span>
                ) : (
                  <span className="rank-badge rank-badge--todo">Not yet</span>
                )}
              </Link>
            </li>
          ))}
        </ol>
        {shown.length === 0 && <p className="empty">No parks match those filters.</p>}
        <SiteFooter />
      </aside>

      <section className="explore__map" aria-label="Map of parks">
        <Suspense fallback={<div className="park-map park-map--loading" />}>
          <ParkMap
            views={country.mapViews}
            places={shown}
            hovered={hovered}
            onHover={setHovered}
            onSelect={(slug) => navigate(`/places/${slug}`)}
          />
        </Suspense>
      </section>
    </div>
  );
}
