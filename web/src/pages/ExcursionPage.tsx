import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EffortBadge } from '../components/EffortBadge';
import { Notes } from '../components/Notes';
import { NotesEditor } from '../components/NotesEditor';
import { PartialBadge } from '../components/PartialBadge';
import { PhotoGrid } from '../components/PhotoGrid';
import { typeName } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { countryPath } from '../lib/countryUrl';
import { excursionPath, isHike, type Company, type DoneExcursion, type Outing } from '../lib/profile';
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

function CompanyLink({ company: { name, url } }: Readonly<{ company: Company }>) {
  return url ? <a href={url} target="_blank" rel="noreferrer">{name} ↗</a> : name;
}

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const when = (o: Outing) => (o.date ? dateFormat.format(new Date(o.date)) : String(o.year));

const stars = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating);

/** Notes and a rating for each time, with a button to edit them. Readers see them joined together instead. */
function EditableOutings({ excursion }: Readonly<{ excursion: DoneExcursion }>) {
  const { save } = useAccount();
  const [editing, setEditing] = useState<string>();
  return excursion.outings.map((o) => (
    <div key={o.id} className="outing">
      {excursion.outings.length > 1 && <h3>{when(o)}</h3>}
      {editing === o.id ? (
        <NotesEditor
          value={{ notes: o.notes, rating: o.rating }}
          about={`${excursion.name}, ${when(o)}`}
          withRating
          onSave={(before, after) => save('outings', o.id, before, after)}
          onClose={() => setEditing(undefined)}
        />
      ) : (
        <>
          {o.rating && <p role="img" aria-label={`${o.rating} of 5 stars`}>{stars(o.rating)}</p>}
          {o.notes ? <Notes text={o.notes} /> : <p className="muted">No notes yet.</p>}
          <button type="button" className="link-button" onClick={() => setEditing(o.id)}>
            {o.notes || o.rating ? 'Edit' : 'Add notes and a rating'}
          </button>
        </>
      )}
    </div>
  ));
}

/** A hike, tour or anything else I've done. */
export function ExcursionPage() {
  const { slug = '' } = useParams();
  const { code, units } = useCountry();
  const { getExcursion, getPlace, hikesAt, otherExcursionsAt, photosForExcursion, thumbnailFor } = useData();
  const { canEdit } = useAccount();
  const excursion = getExcursion(slug);
  if (!excursion) return <NotFound />;
  const hike = isHike(excursion) ? excursion : undefined;
  const place = getPlace(excursion.place);
  const others = [...hikesAt(excursion.place), ...otherExcursionsAt(excursion.place)].filter((e) => e.slug !== slug);

  const stats: [string, React.ReactNode][] = [
    ...(excursion.miles === undefined ? [] : [['Distance', distance.format(excursion.miles, units)] as [string, string]]),
    ...(hike
      ? ([
          ['Elevation gain', hike.gainFt === undefined ? 'Unknown' : elevation.format(hike.gainFt, units)],
          ['Effort', hike.effortBand ? <EffortBadge band={hike.effortBand} score={hike.effort} /> : 'Unknown'],
          ['Type', styleLabel[hike.style!]],
        ] as [string, React.ReactNode][])
      : [['Type', typeName(excursion.type)] as [string, string]]),
    ...(excursion.estHours ? [['Time', `about ${excursion.estHours} hours`] as [string, string]] : []),
    ...(excursion.bestSeason ? [['Best season', excursion.bestSeason.join(', ')] as [string, string]] : []),
    ...(excursion.permit ? [['Permit', excursion.permit] as [string, string]] : []),
    ...(excursion.completed.length ? [[excursion.partial ? 'I tried it' : 'I did it', excursion.completed.join(', ')] as [string, string]] : []),
    ...(excursion.myRating ? [['My rating', stars(excursion.myRating)] as [string, string]] : []),
    ...(excursion.companies.length
      ? [['Went with', excursion.companies.map((c, n) => (
          <span key={c.name}>{n > 0 && ', '}<CompanyLink company={c} /></span>
        ))] as [string, React.ReactNode]]
      : []),
  ];

  const thumb = place && thumbnailFor(place);
  const link = excursion.alltrails ?? excursion.booking ?? excursion.guide;
  const linkLabel = excursion.alltrails ? 'View on AllTrails' : excursion.booking ? 'Tickets' : hike ? 'Read the trail guide' : 'Read the guide';

  return (
    <article className="page hike-page">
      <Link to={countryPath('/hikes', code)} className="back-link back-link--dark">← {hike ? 'All hikes' : 'Hikes and more'}</Link>
      <h1>{excursion.name}</h1>
      {excursion.partial && (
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

      {link && (
        <p>
          <a className="button" href={link} target="_blank" rel="noreferrer">{linkLabel} ↗</a>
        </p>
      )}

      {excursion.logistics && (
        <section>
          <h2>Logistics</h2>
          <ul className="hike-list">
            {excursion.logistics.map((l) => (
              <li key={l.name}><CompanyLink company={l} />: {l.note}</li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>My notes</h2>
        {canEdit ? (
          <EditableOutings key={slug} excursion={excursion} />
        ) : excursion.notes ? (
          <Notes text={excursion.notes} />
        ) : (
          <p className="muted">Notes coming soon.</p>
        )}
      </section>

      <PhotoGrid title="My photos" photos={photosForExcursion(excursion)} />

      {others.length > 0 && (
        <section>
          <h2>More in {place?.name}</h2>
          <ul className="hike-list">
            {others.map((e) => (
              <li key={e.slug}>
                <Link to={excursionPath(e)}>{e.name}</Link> {e.partial && <PartialBadge />} ·{' '}
                {isHike(e) ? (
                  <>{distance.format(e.miles, units)} <EffortBadge band={e.effortBand} score={e.effort} /></>
                ) : (
                  typeName(e.type)
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
