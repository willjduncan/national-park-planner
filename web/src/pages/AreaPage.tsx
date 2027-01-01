import { Link, useParams } from 'react-router-dom';
import { ExcursionCards } from '../components/ExcursionCards';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { areaSlug } from '../lib/areas';
import { countrySlug } from '../lib/countries';
import { withCountry } from '../lib/countryUrl';
import { whereabouts } from '../lib/excursions';
import { excursionPath } from '../lib/profile';
import { useCountry } from '../lib/useCountry';
import { NotFound } from './NotFound';

/** Everything in one area outside the parks, such as a national monument. */
export function AreaPage() {
  const { slug = '' } = useParams();
  const { code } = useCountry();
  const { beyondIn, getExcursion, loading } = useData();
  const { canEdit } = useAccount();
  const trips = beyondIn(code).filter((e) => areaSlug(e) === slug).sort((a, b) => a.name.localeCompare(b.name));
  if (!trips.length) return loading ? <p className="page muted">Loading…</p> : <NotFound />;

  const done = trips.flatMap((e) => getExcursion(e.slug) ?? []);
  const notYet = trips.filter((e) => !e.done);
  return (
    <article className="page">
      <Link to={`/?${withCountry(new URLSearchParams({ show: 'beyond' }), code)}`} className="back-link back-link--dark">← Beyond the parks</Link>
      <h1>{trips[0].area}</h1>
      <p className="muted">{whereabouts({ regions: [...new Set(trips.flatMap((e) => e.regions ?? []))] })}</p>
      {canEdit && <p><Link to={`/log?place=${countrySlug(code)}`}>+ Log an outing</Link></p>}
      {done.length > 0 && <ExcursionCards excursions={done} showPlace={false} />}
      {notYet.length > 0 && (
        <section>
          <h2>Not done yet</h2>
          <ul className="hike-list">
            {notYet.map((e) => <li key={e.slug}><Link to={excursionPath(e)}>{e.name}</Link></li>)}
          </ul>
        </section>
      )}
    </article>
  );
}
