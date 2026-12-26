import { Link, useParams } from 'react-router-dom';
import { EffortBadge } from '../components/EffortBadge';
import { PartialBadge } from '../components/PartialBadge';
import { PhotoGrid } from '../components/PhotoGrid';
import { useData } from '../data/useData';
import { countryPath } from '../lib/countryUrl';
import { distance, elevation } from '../lib/units';
import { useCountry } from '../lib/useCountry';
import { NotFound } from './NotFound';

const styleLabel: Record<string, string> = {
  'day-hike': 'Day hike',
  overnight: 'Overnight',
  'multi-day': 'Multi-day',
  scramble: 'Scramble',
  summit: 'Summit',
};

export function HikePage() {
  const { slug = '' } = useParams();
  const { code, units } = useCountry();
  const { getHike, getPlace, hikesAt, photosForHike, thumbnailFor } = useData();
  const hike = getHike(slug);
  if (!hike) return <NotFound />;
  const place = getPlace(hike.place);
  const others = hikesAt(hike.place).filter((h) => h.slug !== hike.slug);

  const stats: [string, React.ReactNode][] = [
    ['Distance', distance.format(hike.miles, units)],
    ['Elevation gain', hike.gainFt === undefined ? 'Unknown' : elevation.format(hike.gainFt, units)],
    ['Effort', hike.effortBand ? <EffortBadge band={hike.effortBand} score={hike.effort} /> : 'Unknown'],
    ['Type', styleLabel[hike.style!]],
    ...(hike.estHours ? [['Time', `about ${hike.estHours} hours`] as [string, string]] : []),
    ...(hike.bestSeason ? [['Best season', hike.bestSeason.join(', ')] as [string, string]] : []),
    ...(hike.permit ? [['Permit', hike.permit] as [string, string]] : []),
    ...(hike.completed.length ? [[hike.partial ? 'I tried it' : 'I did it', hike.completed.join(', ')] as [string, string]] : []),
    ...(hike.myRating ? [['My rating', '★'.repeat(hike.myRating) + '☆'.repeat(5 - hike.myRating)] as [string, string]] : []),
  ];

  const thumb = place && thumbnailFor(place);

  return (
    <article className="page hike-page">
      <Link to={countryPath('/hikes', code)} className="back-link back-link--dark">← All hikes</Link>
      <h1>{hike.name}</h1>
      {hike.partial && (
        <p className="hike-page__partial">
          <PartialBadge label /> <span className="muted">Treat the distance and gain as approximate.</span>
        </p>
      )}
      {place && (
        <Link to={`/places/${place.slug}`} className="hike-page__place">
          {thumb && <img src={thumb} alt="" />}
          <span>{place.name}</span>
        </Link>
      )}

      <dl className="stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {(hike.alltrails || hike.guide) && (
        <p>
          <a className="button" href={hike.alltrails ?? hike.guide} target="_blank" rel="noreferrer">
            {hike.alltrails ? 'View on AllTrails' : 'Read the trail guide'} ↗
          </a>
        </p>
      )}

      <section>
        <h2>My notes</h2>
        {hike.notes ? (
          hike.notes.split(/\n{2,}/).map((para, n) => <p key={n}>{para}</p>)
        ) : (
          <p className="muted">Notes coming soon.</p>
        )}
      </section>

      <PhotoGrid title="My photos" photos={photosForHike(hike)} />

      {others.length > 0 && (
        <section>
          <h2>More in {place?.name}</h2>
          <ul className="hike-list">
            {others.map((h) => (
              <li key={h.slug}>
                <Link to={`/hikes/${h.slug}`}>{h.name}</Link> {h.partial && <PartialBadge />} · {distance.format(h.miles, units)}{' '}
                <EffortBadge band={h.effortBand} score={h.effort} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
