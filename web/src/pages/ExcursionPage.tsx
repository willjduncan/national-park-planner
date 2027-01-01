import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AddPhotos } from '../components/AddPhotos';
import { EffortBadge } from '../components/EffortBadge';
import { ExcursionEditor } from '../components/ExcursionEditor';
import { Notes } from '../components/Notes';
import { OutingEditor } from '../components/OutingEditor';
import { PartialBadge } from '../components/PartialBadge';
import { PhotoGrid } from '../components/PhotoGrid';
import { CountryTips, ParkTips, Tips } from '../components/Tips';
import { countryOfPlace, getCountry, typeName } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { areaPath, areaSlug } from '../lib/areas';
import { isCountrySlug } from '../lib/countries';
import { countryPath, withCountry } from '../lib/countryUrl';
import { formatDays, hikeStyles, routeTypes } from '../lib/excursions';
import { formatMonths } from '../lib/months';
import { stars, whenDone } from '../lib/outings';
import { excursionPath, isHike, type Company, type DoneExcursion, type Excursion } from '../lib/profile';
import { distance, elevation, type Units } from '../lib/units';
import { useCountry } from '../lib/useCountry';
import { NotFound } from './NotFound';

function CompanyLink({ company: { name, url } }: Readonly<{ company: Company }>) {
  return url ? <a href={url} target="_blank" rel="noreferrer">{name} ↗</a> : name;
}

/** Each time, with a button to edit it. Readers see the reviews joined together instead. */
function EditableOutings({ excursion, units }: Readonly<{ excursion: DoneExcursion; units: Units }>) {
  const { getListed } = useData();
  const { saveOuting } = useAccount();
  const [editing, setEditing] = useState<string>();
  return (
    <>
      {excursion.outings.map((o) => (
        <div key={o.id} id={`outing-${o.id}`} className="outing">
          {editing === o.id ? (
            <OutingEditor
              // What's listed, not what was done.
              excursion={getListed(excursion.slug)!}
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
          <AddPhotos to={{ place: excursion.place, outing: o.id }} label={`from ${whenDone(o)}`} date={o.date} />
        </div>
      ))}
      {!editing && <p className="outing"><Link to={`/log?excursion=${excursion.slug}`}>+ Log another time</Link></p>}
    </>
  );
}

/** Edits what's listed, which is the same for everyone. Shows nothing to readers. */
function EditableFacts({ slug, onDeleted }: Readonly<{ slug: string; onDeleted?: () => void }>) {
  const { getListed } = useData();
  const { canEdit, saveExcursion } = useAccount();
  const [editing, setEditing] = useState(false);
  const listed = getListed(slug);
  if (!canEdit || !listed) return null;
  if (!editing) return <p><button type="button" className="link-button" onClick={() => setEditing(true)}>Edit the details</button></p>;
  return (
    <section>
      <h2>Details</h2>
      <ExcursionEditor
        place={listed.place}
        excursion={listed}
        units={getCountry(countryOfPlace(listed.place)!).units}
        onSave={async (...edit) => {
          const result = await saveExcursion(...edit);
          if (result.status === 'saved' && !result.current) onDeleted?.();
          return result;
        }}
        onClose={() => setEditing(false)}
      />
    </section>
  );
}

/** The page that lists everything at a park, or outside a country's parks. */
const pathOf = (place: string) => (isCountrySlug(place) ? `/?${withCountry(new URLSearchParams({ show: 'beyond' }), countryOfPlace(place)!)}` : `/places/${place}`);

/** One that is listed, but not in the owner's history. */
function NotDoneYet({ excursion, onDeleted }: Readonly<{ excursion: Excursion; onDeleted: () => void }>) {
  const { whereIs } = useData();
  const { canEdit } = useAccount();
  const { code } = useCountry();
  return (
    <article className="page">
      <Link to={pathOf(excursion.place)} className="back-link back-link--dark">← {whereIs(excursion)}</Link>
      <h1>{excursion.name}</h1>
      <p className="muted">I haven't done this one yet.</p>
      {canEdit && <p><Link className="button" to={`/log?excursion=${excursion.slug}`}>+ Log it</Link></p>}
      <EditableFacts slug={excursion.slug} onDeleted={onDeleted} />
      <Tips slug={excursion.slug} />
      <ParkTips excursion={excursion} />
      <CountryTips code={code} excursion={excursion} />
    </article>
  );
}

/** A hike, tour or anything else I've done. */
export function ExcursionPage() {
  const { slug = '' } = useParams();
  const { code, units } = useCountry();
  const { getExcursion, getListed, getPlace, hikesAt, loading, otherExcursionsAt, photosForExcursion, thumbnailFor, whereIs } = useData();
  const { canEdit } = useAccount();
  /** The park, or the country, to go to once this has been deleted. Only one that nobody has done can be. */
  const [leaveTo, setLeaveTo] = useState<string>();
  if (leaveTo) return <Navigate to={pathOf(leaveTo)} replace />;
  const excursion = getExcursion(slug);
  if (!excursion) {
    const listed = getListed(slug);
    if (listed) return <NotDoneYet key={slug} excursion={listed} onDeleted={() => setLeaveTo(listed.place)} />;
    return loading ? <p className="page muted">Loading…</p> : <NotFound />;
  }
  const hike = isHike(excursion) ? excursion : undefined;
  const place = getPlace(excursion.place);
  const area = place ? undefined : areaSlug(excursion);
  const others = [...hikesAt(excursion.place), ...otherExcursionsAt(excursion.place)].filter(
    // Outside the parks, only what's in the same area: a whole country is too much.
    (e) => e.slug !== slug && (place || (area && areaSlug(e) === area)),
  );

  // Only the listed distance: what they did themselves may have been there and back.
  const oneWay = excursion.route === 'point-to-point' && excursion.miles === getListed(slug)?.miles;
  const time = [excursion.days && formatDays(excursion.days), excursion.estHours && `about ${excursion.estHours} hours`].filter(Boolean);
  const stats: [string, React.ReactNode][] = [
    ...(excursion.miles === undefined ? [] : [['Distance', distance.format(excursion.miles, units) + (oneWay ? ' one way' : '')] as [string, string]]),
    ...(excursion.route ? [['Route', routeTypes[excursion.route]] as [string, string]] : []),
    ...(hike
      ? ([
          ['Elevation gain', hike.gainFt === undefined ? 'Unknown' : elevation.format(hike.gainFt, units)],
          ['Effort', hike.effortBand ? <EffortBadge band={hike.effortBand} score={hike.effort} /> : 'Unknown'],
          ['Type', hikeStyles[hike.style!]],
        ] as [string, React.ReactNode][])
      : [['Type', typeName(excursion.type)] as [string, string]]),
    ...(time.length ? [['Time', time.join(', ')] as [string, string]] : []),
    ...(excursion.bestMonths ? [['Best months', formatMonths(excursion.bestMonths)] as [string, string]] : []),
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
      {place ? (
        <Link to={`/places/${place.slug}`} className="hike-page__place">
          {thumb && <img src={thumb} alt="" />}
          <span>{place.name}</span>
        </Link>
      ) : (
        <p className="muted">{area && others.length > 0 ? <Link to={areaPath(area)}>{whereIs(excursion)}</Link> : whereIs(excursion)}</p>
      )}

      <dl className="stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <EditableFacts key={`facts of ${slug}`} slug={slug} />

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
      <CountryTips key={`country of ${slug}`} code={code} excursion={excursion} />

      <PhotoGrid title="My photos" photos={photosForExcursion(excursion)} />

      {others.length > 0 && (
        <section>
          <h2>More in {place?.name ?? excursion.area}</h2>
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
