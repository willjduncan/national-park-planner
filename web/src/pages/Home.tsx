import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { Pin } from '../components/ParkMap';
import { SiteFooter } from '../components/SiteFooter';
import { Tips } from '../components/Tips';
import { useAccount } from '../data/useAccount';
import { excursionTypes } from '../data/content';
import { useData } from '../data/useData';
import { groupByArea } from '../lib/areas';
import { countrySlug } from '../lib/countries';
import { countryPath, withCountry } from '../lib/countryUrl';
import {
  activityOptions,
  filterBeyond,
  filterPlaces,
  filtersFromParams,
  filtersToParams,
  regionOptions,
  type PlaceFilters,
  type PlaceSort,
  type Show,
  type VisitStatus,
} from '../lib/filterPlaces';
import { whereabouts } from '../lib/excursions';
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

interface RowProps {
  to: string;
  name: string;
  thumb?: string;
  /** Where it is. */
  meta: string;
  badge: ReactNode;
  isHovered: boolean;
  onHover: (on: boolean) => void;
}

function PlaceRow({ to, name, thumb, meta, badge, isHovered, onHover }: Readonly<RowProps>) {
  return (
    <li>
      <Link
        to={to}
        className={`place-row${isHovered ? ' is-hovered' : ''}`}
        onMouseEnter={() => onHover(true)}
        onMouseLeave={() => onHover(false)}
        onFocus={() => onHover(true)}
        onBlur={() => onHover(false)}
      >
        {thumb ? <img className="place-row__thumb" src={thumb} alt="" loading="lazy" /> : <span className="place-row__thumb" />}
        <span className="place-row__body">
          <span className="place-row__name">{name}</span>
          <span className="place-row__meta">{meta}</span>
        </span>
        {badge}
      </Link>
    </li>
  );
}

const notYet = <span className="rank-badge rank-badge--todo">Not yet</span>;
const placePath = (slug: string) => `/places/${slug}`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function Home() {
  const country = useCountry();
  const { activitiesAt, beyondIn, placesIn, thumbnailFor, thumbnailForExcursion, visitedCountIn } = useData();
  const { canEdit } = useAccount();
  const places = useMemo(() => placesIn(country.code), [placesIn, country]);
  const beyond = useMemo(() => beyondIn(country.code), [beyondIn, country]);
  const regionLabel = country.regionLabel.toLowerCase();
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  const filters = useMemo(() => filtersFromParams(new URLSearchParams(key)), [key]);
  const { show } = filters;
  const shown = useMemo(() => (show === 'beyond' ? [] : filterPlaces(places, filters, activitiesAt)), [places, filters, show, activitiesAt]);
  const shownBeyond = useMemo(() => (show === 'parks' ? [] : filterBeyond(beyond, filters)), [beyond, filters, show]);
  const stops = useMemo(() => groupByArea(shownBeyond), [shownBeyond]);
  const regions = useMemo(
    () => regionOptions([...(show === 'beyond' ? [] : places), ...(show === 'parks' ? [] : beyond)], filters.region),
    [places, beyond, show, filters.region],
  );
  const activities = useMemo(
    () =>
      activityOptions(
        excursionTypes,
        [...(show === 'beyond' ? [] : places.flatMap((p) => activitiesAt(p.slug))), ...(show === 'parks' ? [] : beyond.map((e) => e.type))],
        filters.activity,
      ),
    [places, beyond, show, activitiesAt, filters.activity],
  );
  const pins = useMemo<Pin[]>(
    () => [
      ...shown.map(({ slug, name, visited, details }) => ({ path: placePath(slug), name, visited, location: details?.location, isPark: true })),
      ...stops.map(({ path, name, trips, location }) => ({
        path,
        name: trips.length > 1 ? `${name}, ${count(trips.length, 'trip')}` : name,
        visited: trips.some((e) => e.done),
        location,
        isPark: false,
      })),
    ],
    [shown, stops],
  );
  const [hovered, setHovered] = useState<string | null>(null);
  const navigate = useNavigate();

  const searchLabel = `Search ${show === 'beyond' ? 'trips' : 'parks'} or ${regionLabel}`;

  const update = (patch: Partial<PlaceFilters>) =>
    setParams(withCountry(filtersToParams({ ...filters, ...patch }), country.code), { replace: true });

  /** Where a row goes, which is also how it's matched with its pin. */
  const linkTo = (path: string) => ({ to: path, isHovered: hovered === path, onHover: (on: boolean) => setHovered(on ? path : null) });

  return (
    <div className="explore">
      <aside className="explore__panel">
        <div className="explore__intro">
          <h1>{show === 'beyond' ? 'Beyond the parks' : 'The parks'}</h1>
          {show === 'beyond' ? <p>Hikes, tours and sights outside the national parks.</p> : <p>
            <strong>{visitedCountIn(country.code)}</strong> of {places.length} national parks visited so far, ranked
            from favorite on down. Pick one from the list or the map.
          </p>}
          {canEdit && show !== 'beyond' && visitedCountIn(country.code) > 1 && <p><Link to={countryPath('/ranking', country.code)}>Change the ranking</Link></p>}
        </div>

        <CountryTipList key={country.code} code={country.code} name={country.nameInText ?? country.name} />

        <div className="filters">
          {/* Only once there's something to switch to, but always with a way back to the parks. */}
          {(beyond.length > 0 || show !== 'parks') && (
            <div className="segmented" role="group" aria-label="Show">
              {(
                [
                  ['parks', 'Parks'],
                  ['beyond', 'Beyond'],
                  ['all', 'Everything'],
                ] as [Show, string][]
              ).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={show === value} onClick={() => update({ show: value })}>{label}</button>
              ))}
            </div>
          )}
          <input
            type="search"
            placeholder={searchLabel}
            aria-label={searchLabel}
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
              {regions.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select aria-label="Activity" value={filters.activity} onChange={(e) => update({ activity: e.target.value })}>
              <option value="">Any activity</option>
              {activities.map(({ id, name }) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
            {show !== 'beyond' && <select
              aria-label="Sort by"
              value={filters.sort}
              onChange={(e) => update({ sort: e.target.value as PlaceSort })}
            >
              <option value="rank">My ranking</option>
              <option value="name">Name</option>
              <option value="established">Oldest first</option>
              <option value="size">Largest first</option>
            </select>}
          </div>
        </div>

        <p className="explore__count" aria-live="polite">
          {[
            show !== 'beyond' && (shown.length === places.length ? `${shown.length} parks` : `${shown.length} of ${places.length} parks`),
            show !== 'parks' && (shownBeyond.length === beyond.length ? count(beyond.length, 'trip') : `${shownBeyond.length} of ${count(beyond.length, 'trip')}`),
          ].filter(Boolean).join(' and ')}
        </p>

        {shown.length > 0 && (
          <ol className="place-list">
            {shown.map((p) => (
              <PlaceRow
                key={p.slug}
                name={p.name}
                thumb={thumbnailFor(p)}
                meta={p.regions.join(', ')}
                badge={p.visited ? <span className="rank-badge" title="My ranking">#{p.rank}</span> : notYet}
                {...linkTo(placePath(p.slug))}
              />
            ))}
          </ol>
        )}
        {shownBeyond.length > 0 && (
          <>
            {show === 'all' && <h2 className="explore__beyond">Beyond the parks</h2>}
            <ul className="place-list">
              {stops.map(({ path, name, trips }) => (
                <PlaceRow
                  key={path}
                  name={name}
                  thumb={trips.map((e) => thumbnailForExcursion(e.slug)).find(Boolean)}
                  meta={trips.length > 1 ? `${count(trips.length, 'trip')}, ${whereabouts({ regions: [...new Set(trips.flatMap((e) => e.regions ?? []))] })}` : whereabouts(trips[0])}
                  badge={trips.some((e) => e.done) ? <span className="rank-badge">{Math.max(...trips.flatMap((e) => e.years))}</span> : notYet}
                  {...linkTo(path)}
                />
              ))}
            </ul>
          </>
        )}
        {pins.length === 0 && <p className="empty">Nothing matches those filters.</p>}
        <SiteFooter />
      </aside>

      <section className="explore__map" aria-label="Map of parks">
        <Suspense fallback={<div className="park-map park-map--loading" />}>
          <ParkMap
            views={country.mapViews}
            pins={pins}
            hovered={hovered}
            onHover={setHovered}
            onSelect={(path) => void navigate(path)}
          />
        </Suspense>
      </section>
    </div>
  );
}
