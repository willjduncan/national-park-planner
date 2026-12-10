import { Link, useParams } from 'react-router-dom';
import { ConditionsPanel } from '../components/ConditionsPanel';
import { EffortBadge } from '../components/EffortBadge';
import { getPlace, hikesAt, photosFor, places, visitedCount } from '../data/content';
import { NotFound } from './NotFound';

const number = new Intl.NumberFormat('en-US');

function formatFee(cost: string) {
  const n = Number(cost);
  return n === 0 ? 'Free' : `$${n % 1 === 0 ? n : n.toFixed(2)}`;
}

export function PlacePage() {
  const { slug = '' } = useParams();
  const place = getPlace(slug);
  if (!place) return <NotFound />;

  const nps = place.nps;
  const [hero, ...gallery] = photosFor(place);
  const mine = place.photos.length > 0;
  const hikes = [...hikesAt(place.slug)].sort((a, b) => (b.effort ?? -1) - (a.effort ?? -1));

  // Previous and next by my ranking, so visited parks can be browsed in order.
  const ranked = places.filter((p) => p.rank !== undefined).sort((a, b) => a.rank! - b.rank! || a.name.localeCompare(b.name));
  const i = ranked.findIndex((p) => p.slug === place.slug);
  const prev = i > 0 ? ranked[i - 1] : undefined;
  const next = i >= 0 && i < ranked.length - 1 ? ranked[i + 1] : undefined;

  const stats: [string, string][] = [
    ['States', place.states.join(', ')],
    ...(place.established ? [['Established', String(place.established)] as [string, string]] : []),
    ...(place.acres ? [['Acres', number.format(place.acres)] as [string, string]] : []),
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
          <Link to="/" className="back-link">← All parks</Link>
          <h1>{place.name}</h1>
          <p className="place-hero__meta">
            {place.visited ? (
              <span className="rank-badge rank-badge--large">
                #{place.rank} <small>of {visitedCount} visited</small>
              </span>
            ) : (
              <span className="rank-badge rank-badge--todo rank-badge--large">On the list</span>
            )}
          </p>
        </div>
        {hero?.credit && <p className="photo-credit">Photo: {hero.credit}</p>}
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
              {place.notes ? (
                place.notes.split(/\n{2,}/).map((para, n) => <p key={n}>{para}</p>)
              ) : (
                <p className="muted">
                  {place.visited ? 'Notes on this park are coming soon.' : "I haven't been here yet."}
                </p>
              )}
            </section>

            {place.npsCode && (
              <section>
                <h2>Conditions right now</h2>
                <ConditionsPanel parkCode={place.npsCode} />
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
                      <Link to={`/hikes/${h.slug}`}><strong>{h.name}</strong></Link> · {h.miles} mi
                      {h.gainFt !== undefined && ` · ${number.format(h.gainFt)} ft gain`}
                      <EffortBadge band={h.effortBand} score={h.effort} />
                      {h.alltrails && (
                        <a className="external" href={h.alltrails} target="_blank" rel="noreferrer">AllTrails ↗</a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {nps && (
              <section>
                <h2>About the park</h2>
                <p>{nps.description}</p>
                {nps.weatherInfo && (
                  <>
                    <h3>Weather</h3>
                    <p>{nps.weatherInfo}</p>
                  </>
                )}
              </section>
            )}
          </div>

          {nps && (
            <aside className="place__side">
              <section className="card">
                <h2>Plan a visit</h2>
                <ul className="links">
                  <li><a href={nps.url} target="_blank" rel="noreferrer">Official NPS site ↗</a></li>
                  <li><a href={nps.directionsUrl} target="_blank" rel="noreferrer">Directions ↗</a></li>
                </ul>
                {nps.entranceFees.length > 0 && (
                  <>
                    <h3>Entrance fees</h3>
                    <ul className="fees">
                      {nps.entranceFees.map((f) => (
                        <li key={f.title}>
                          <span>{f.title.replace(/^Entrance - /, '')}</span>
                          <strong>{formatFee(f.cost)}</strong>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            </aside>
          )}
        </div>

        {gallery.length > 0 && (
          <section className="gallery">
            <h2>{mine ? 'My photos' : 'Photos'}</h2>
            <div className="gallery__grid">
              {gallery.map((img) => (
                <figure key={img.src}>
                  <a href={img.srcSet ? img.src.replace(/-1024\.webp$/, '-1600.webp') : img.src} target="_blank" rel="noreferrer">
                    <img src={img.src} srcSet={img.srcSet} sizes="(max-width: 860px) 100vw, 360px" alt={img.alt} loading="lazy" />
                  </a>
                  {(img.caption || img.credit) && (
                    <figcaption>{img.caption}{img.credit && <small> · {img.credit}</small>}</figcaption>
                  )}
                </figure>
              ))}
            </div>
          </section>
        )}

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
