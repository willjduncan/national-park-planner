import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EffortBadge } from '../components/EffortBadge';
import { Notes } from '../components/Notes';
import { OutingEditor } from '../components/OutingEditor';
import { PartialBadge } from '../components/PartialBadge';
import { PhotoGrid } from '../components/PhotoGrid';
import { ParkTips, Tips } from '../components/Tips';
import { listedExcursion, typeName } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { countryPath } from '../lib/countryUrl';
import { stars, whenDone } from '../lib/outings';
import { excursionPath, isHike, type Company, type DoneExcursion, type Excursion } from '../lib/profile';
import { distance, elevation, type Units } from '../lib/units';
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

/** Each time, with a button to edit it. Readers see the reviews joined together instead. */
function EditableOutings({ excursion, units }: Readonly<{ excursion: DoneExcursion; units: Units }>) {
  const { saveOuting } = useAccount();
  const [editing, setEditing] = useState<string>();
  return (
    <>
      {excursion.outings.map((o) => (
        <div key={o.id} className="outing">
          {editing === o.id ? (
            <OutingEditor
              // What's listed, not what was done.
              excursion={listedExcursion(excursion.slug)!}
              outing={o}
              units={units}
              onSave={(before, after) => saveOuting(o.id, before, after)}
              onClose={() => setEditing(undefined)}
            />
          ) : (
            <>
              <h3>{whenDone(o)}</h3>
              {o.rating && <p role="img" aria-label={`${o.rating} of 5 stars`}>{stars(o.rating)}</p>}
              {o.notes ? <Notes text={o.notes} /> : <p className="muted">Not reviewed yet.</p>}
              {/* One at a time: opening another would drop what's been typed. */}
              {!editing && (
                <button type="button" className="link-button" onClick={() => setEditing(o.id)}>
                  Edit<span className="visually-hidden"> {whenDone(o)}</span>
                </button>
              )}
            </>
          )}
        </div>
      ))}
      {!editing && <p className="outing"><Link to={`/log?excursion=${excursion.slug}`}>+ Log another time</Link></p>}
    </>
  );
}

/** One that is listed, but not in the owner's history. */
function NotDoneYet({ excursion }: Readonly<{ excursion: Excursion }>) {
  const { getPlace } = useData();
  const { canEdit } = useAccount();
  return (
    <article className="page">
      <Link to={`/places/${excursion.place}`} className="back-link back-link--dark">← {getPlace(excursion.place)?.name}</Link>
      <h1>{excursion.name}</h1>
      <p className="muted">I haven't done this one yet.</p>
      {canEdit && <p><Link className="button" to={`/log?excursion=${excursion.slug}`}>+ Log it</Link></p>}
      <Tips slug={excursion.slug} />
      <ParkTips excursion={excursion} />
    </article>
  );
}

/** A hike, tour or anything else I've done. */
export function ExcursionPage() {
  const { slug = '' } = useParams();
  const { code, units } = useCountry();
  const { getExcursion, getPlace, hikesAt, otherExcursionsAt, photosForExcursion, thumbnailFor } = useData();
  const { canEdit } = useAccount();
  const excursion = getExcursion(slug);
  if (!excursion) {
    const listed = listedExcursion(slug);
    return listed ? <NotDoneYet key={slug} excursion={listed} /> : <NotFound />;
  }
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
  const link = excursion.alltrails ?? excursion.guide;
  const linkLabel = excursion.alltrails ? 'View on AllTrails' : hike ? 'Read the trail guide' : 'Read the guide';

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

      <section>
        <h2>My review</h2>
        {canEdit ? (
          <EditableOutings key={slug} excursion={excursion} units={units} />
        ) : excursion.notes ? (
          <Notes text={excursion.notes} />
        ) : (
          <p className="muted">Review coming soon.</p>
        )}
      </section>

      <Tips key={slug} slug={slug} />
      <ParkTips key={`park of ${slug}`} excursion={excursion} />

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
