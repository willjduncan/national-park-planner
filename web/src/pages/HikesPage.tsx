import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EffortBadge } from '../components/EffortBadge';
import { ExcursionCards } from '../components/ExcursionCards';
import { PartialBadge } from '../components/PartialBadge';
import type { EffortBand } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import {
  filterHikes,
  hikeFiltersFromParams,
  hikeFiltersToParams,
  type HikeFilters,
  type HikeSort,
} from '../lib/filterHikes';
import { routeTypes, type RouteType } from '../lib/excursions';
import { countrySlug, isCountrySlug } from '../lib/countries';
import { countryPath, withCountry } from '../lib/countryUrl';
import { monthNames } from '../lib/months';
import { distance, elevation } from '../lib/units';
import { useCountry } from '../lib/useCountry';

const number = new Intl.NumberFormat('en-US');
const bands: EffortBand[] = ['Easy', 'Moderate', 'Hard', 'Very hard', 'Brutal'];

export function HikesPage() {
  const { code, units } = useCountry();
  const { getPlace, hikesIn, otherExcursionsIn, whereIs } = useData();
  const { canEdit } = useAccount();
  const placeName = (slug: string) => getPlace(slug)?.name ?? slug;
  const hikes = useMemo(() => hikesIn(code), [hikesIn, code]);
  const beyondCount = hikes.filter((h) => isCountrySlug(h.place)).length;
  const hikePlaces = [...new Set(hikes.map((h) => h.place).filter((p) => !isCountrySlug(p)))].sort((a, b) => placeName(a).localeCompare(placeName(b)));
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  const filters = useMemo(() => hikeFiltersFromParams(new URLSearchParams(key)), [key]);
  const shown = useMemo(() => filterHikes(hikes, filters, whereIs), [hikes, filters, whereIs]);
  // flushSync, or on slow devices the change waits behind loading photos and typing loses letters.
  const update = (patch: Partial<HikeFilters>) =>
    setParams(withCountry(hikeFiltersToParams({ ...filters, ...patch }), code), { replace: true, flushSync: true });

  // The filters are about hikes, so the rest shows only when none is set.
  const filtering = Boolean(filters.query || filters.place || filters.effort || filters.route || filters.month);
  const others = filtering ? [] : otherExcursionsIn(code);

  const partialCount = hikes.filter((h) => h.partial).length;
  const totalMiles = hikes.reduce((sum, h) => sum + h.totalMiles, 0);

  return (
    <div className="page page--wide">
      <h1>Hikes</h1>
      {canEdit && <p><Link className="button" to={countryPath('/log', code)}>+ Log an outing</Link></p>}
      <p className="muted">
        {hikes.length} {hikes.length === 1 ? 'hike' : 'hikes'} across {hikePlaces.length} {hikePlaces.length === 1 ? 'park' : 'parks'}{beyondCount > 0 && ` and ${beyondCount} ${beyondCount === 1 ? 'place' : 'places'} beyond them`}, about{' '}
        {number.format(Math.round(distance.value(totalMiles, units)))} {units === 'metric' ? 'kilometers' : 'miles'}{' '}
        on foot{partialCount > 0 && <>, plus {partialCount} I only partly finished<PartialBadge /></>}. Effort is √(elevation gain × 2 × miles), the formula Shenandoah uses for its trail ratings{units === 'metric' && ', worked out in feet and miles'}.
      </p>

      <div className="filters filters--inline">
        <input
          type="search"
          placeholder="Search hikes or parks"
          aria-label="Search hikes or parks"
          value={filters.query}
          onChange={(e) => update({ query: e.target.value })}
        />
        <select aria-label="Park" value={filters.place} onChange={(e) => update({ place: e.target.value })}>
          <option value="">All parks</option>
          {hikePlaces.map((s) => (
            <option key={s} value={s}>{placeName(s)}</option>
          ))}
          {beyondCount > 0 && <option value={countrySlug(code)}>Outside the parks</option>}
        </select>
        <select
          aria-label="Effort"
          value={filters.effort}
          onChange={(e) => update({ effort: e.target.value as EffortBand | '' })}
        >
          <option value="">Any effort</option>
          {bands.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select aria-label="Route" value={filters.route} onChange={(e) => update({ route: e.target.value as RouteType | '' })}>
          <option value="">Any route</option>
          {Object.entries(routeTypes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select aria-label="Month" value={filters.month} onChange={(e) => update({ month: e.target.value })}>
          <option value="">Any month</option>
          {monthNames.map((name, i) => <option key={name} value={i + 1}>Good in {name}</option>)}
        </select>
        <select aria-label="Sort by" value={filters.sort} onChange={(e) => update({ sort: e.target.value as HikeSort })}>
          <option value="effort">Hardest first</option>
          <option value="miles">Longest first</option>
          <option value="gain">Most climbing first</option>
          <option value="rating">My rating</option>
          <option value="name">Name</option>
        </select>
      </div>

      <div className="view-bar">
        <p className="explore__count" aria-live="polite">
          {shown.length === hikes.length ? `${shown.length} ${shown.length === 1 ? 'hike' : 'hikes'}` : `${shown.length} of ${hikes.length} hikes`}
        </p>
        <div className="segmented" role="group" aria-label="Show hikes as">
          {(['cards', 'table'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={filters.view === v} onClick={() => update({ view: v })}>
              {v === 'cards' ? 'Photos' : 'Table'}
            </button>
          ))}
        </div>
      </div>

      {filters.view === 'cards' ? <ExcursionCards excursions={shown} /> : (
        <div className="table-wrap">
          <table className="hike-table">
            <thead>
              <tr>
                <th>Hike</th>
                <th>Park</th>
                <th className="num">{units === 'metric' ? 'Km' : 'Miles'}</th>
                <th className="num">Gain ({elevation.unit(units)})</th>
                <th>Effort</th>
                <th>Done</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((h) => (
                <tr key={h.slug}>
                  <td>
                    <Link to={`/hikes/${h.slug}`} className="hike-table__name">{h.name}</Link>
                    {h.partial && <PartialBadge />}
                    {h.permit && <span className="tag">Permit</span>}
                  </td>
                  <td>{isCountrySlug(h.place) ? whereIs(h) : <Link to={`/places/${h.place}`}>{placeName(h.place)}</Link>}</td>
                  <td className="num">{distance.value(h.miles, units)}</td>
                  <td className="num">{h.gainFt === undefined ? '–' : elevation.value(h.gainFt, units)}</td>
                  <td><EffortBadge band={h.effortBand} score={h.effort} /></td>
                  <td>{h.completed.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {shown.length === 0 && <p className="empty">No hikes match those filters.</p>}

      {others.length > 0 && (
        <section className="more-excursions">
          <h2>More than hikes</h2>
          <ExcursionCards excursions={others} />
        </section>
      )}
    </div>
  );
}
