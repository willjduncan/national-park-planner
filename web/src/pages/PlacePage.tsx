import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AddPhotos } from '../components/AddPhotos';
import { ConditionsPanel } from '../components/ConditionsPanel';
import { EffortBadge } from '../components/EffortBadge';
import { ExcursionCards } from '../components/ExcursionCards';
import { Notes } from '../components/Notes';
import { PartialBadge } from '../components/PartialBadge';
import { PhotoGrid } from '../components/PhotoGrid';
import { PhotoCredit } from '../components/PhotoCredit';
import { CountryTips, Tips } from '../components/Tips';
import { VisitEditor } from '../components/VisitEditor';
import { getCountry } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { countryPath } from '../lib/countryUrl';
import { area, distance, elevation } from '../lib/units';
import { NotFound } from './NotFound';

function formatFee(n: number) {
  return n === 0 ? 'Free' : `$${n % 1 === 0 ? n : n.toFixed(2)}`;
}

export function PlacePage() {
  const { slug = '' } = useParams();
  const { getPlace, hikesAt, otherExcursionsAt, photosFor, placesIn, visitedCountIn } = useData();
  const { canEdit, saveVisit } = useAccount();
  const [editing, setEditing] = useState<string>();
  const place = getPlace(slug);
  if (!place) return <NotFound />;

  const country = getCountry(place.country);
  const { units } = country;
  const details = place.details;
  const photos = photosFor(place);
  const hero = photos.at(0);
  const mine = place.photos.length > 0;
  const hikes = [...hikesAt(place.slug)].sort((a, b) => (b.effort ?? -1) - (a.effort ?? -1));

  const others = otherExcursionsAt(place.slug);

  // Previous and next by my ranking, so visited parks can be browsed in order.
  const ranked = placesIn(country.code).filter((p) => p.rank !== undefined).sort((a, b) => a.rank! - b.rank! || a.name.localeCompare(b.name));
  const i = ranked.findIndex((p) => p.slug === place.slug);
  const prev = i > 0 ? ranked[i - 1] : undefined;
  const next = i >= 0 && i < ranked.length - 1 ? ranked[i + 1] : undefined;

  const stats: [string, string][] = [
    [country.regionLabel, place.regions.join(', ')],
    ...(place.established ? [['Established', String(place.established)] as [string, string]] : []),
    ...(place.acres ? [area(place.acres, units)] : []),
    ...(place.visitors2024M !== undefined
      ? [['Visitors (2024)', `${place.visitors2024M}M`] as [string, string]]
      : []),
    ...(place.yearsVisited.length ? [['My visits', place.yearsVisited.join(', ')] as [string, string]] : []),
  ];

  return (
    <article className="place">
      <header className="place-hero">
        {hero && (
          <img className="place-hero__img" src={hero.src} srcSet={hero.srcSet} sizes="100vw" alt={hero.alt} />
        )}
        <div className="place-hero__shade" />
        <div className="place-hero__content">
          <Link to={countryPath('/', country.code)} className="back-link">← All parks</Link>
          <h1>{place.name}</h1>
          <p className="place-hero__meta">
            {place.visited ? (
              <span className="rank-badge rank-badge--large">
                #{place.rank} <small>of {visitedCountIn(country.code)} visited</small>
              </span>
            ) : (
              <span className="rank-badge rank-badge--todo rank-badge--large">On the list</span>
            )}
          </p>
        </div>
        {hero?.credit && <p className="photo-credit">Photo: <PhotoCredit credit={hero.credit} url={hero.creditUrl} /></p>}
      </header>

      <div className="place__body">
        <dl className="stats">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        <div className="place__grid">
          <div className="place__main">
            <section>
              <h2>My take</h2>
              {editing === place.slug ? (
                <VisitEditor
                  key={place.slug}
                  visit={place.visited ? { years: place.yearsVisited, notes: place.notes } : null}
                  onSave={(before, after) => saveVisit(place.slug, before, after)}
                  onClose={() => setEditing(undefined)}
                />
              ) : place.notes ? (
                <Notes text={place.notes} />
              ) : (
                <p className="muted">
                  {place.visited ? 'Notes on this park are coming soon.' : "I haven't been here yet."}
                </p>
              )}
              {canEdit && editing !== place.slug && (
                <button type="button" className="link-button" onClick={() => setEditing(place.slug)}>
                  {place.visited ? 'Edit' : '+ Add a visit'}
                </button>
              )}
              {canEdit && place.visited && <AddPhotos key={`photos of ${place.slug}`} to={{ place: place.slug }} label={`of ${place.name}`} />}
            </section>

            <div id="tips"><Tips key={place.slug} slug={place.slug} /></div>
            <CountryTips key={`country of ${place.slug}`} code={country.code} />

            {details && (
              <section>
                <h2>Conditions right now</h2>
                <ConditionsPanel place={place.slug} source={details.source} officialUrl={details.officialUrl} units={units} />
              </section>
            )}

            <section>
              <h2>Hikes</h2>
              {hikes.length === 0 ? (
                <p className="muted">No hikes logged here yet.</p>
              ) : (
                <ul className="hike-list">
                  {hikes.map((h) => (
                    <li key={h.slug}>
                      <Link to={`/hikes/${h.slug}`}><strong>{h.name}</strong></Link>
                      {h.partial && <PartialBadge />} · {distance.format(h.miles, units)}
                      {h.gainFt !== undefined && ` · ${elevation.format(h.gainFt, units)} gain`}
                      <EffortBadge band={h.effortBand} score={h.effort} />
                      {h.alltrails && (
                        <a className="external" href={h.alltrails} target="_blank" rel="noreferrer">AllTrails ↗</a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canEdit && <p><Link to={`/log?place=${place.slug}`}>+ Log an outing here</Link></p>}
            </section>

            {others.length > 0 && (
              <section>
                <h2>Also did here</h2>
                <ExcursionCards excursions={others} showPlace={false} />
              </section>
            )}

            {details?.description && (
              <section>
                <h2>About the park</h2>
                <p>{details.description}</p>
                {details.weatherInfo && (
                  <>
                    <h3>Weather</h3>
                    <p>{details.weatherInfo}</p>
                  </>
                )}
              </section>
            )}
          </div>

          {details && (
            <aside className="place__side">
              <section className="card">
                <h2>Plan a visit</h2>
                <ul className="links">
                  {details.officialUrl && (
                    <li><a href={details.officialUrl} target="_blank" rel="noreferrer">Official {details.source} site ↗</a></li>
                  )}
                  {details.directionsUrl && (
                    <li><a href={details.directionsUrl} target="_blank" rel="noreferrer">Directions ↗</a></li>
                  )}
                </ul>
                {details.fees.length > 0 && (
                  <>
                    <h3>Entrance fees</h3>
                    <ul className="fees">
                      {details.fees.map((f, n) => (
                        // Some parks list two fees with the same title.
                        <li key={n}>
                          <span>{f.title}</span>
                          <strong>{formatFee(f.usd)}</strong>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {details.attribution && <p className="attribution">{details.attribution}</p>}
              </section>
            </aside>
          )}
        </div>

        <PhotoGrid title={mine ? 'My photos' : 'Photos'} photos={photos} firstIsBanner />

        {(prev || next) && (
          <nav className="pager" aria-label="Browse by ranking">
            {prev ? <Link to={`/places/${prev.slug}`}>← #{prev.rank} {prev.name}</Link> : <span />}
            {next && <Link to={`/places/${next.slug}`}>#{next.rank} {next.name} →</Link>}
          </nav>
        )}
      </div>
    </article>
  );
}
