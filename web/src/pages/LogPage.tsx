import { useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { ExcursionEditor } from '../components/ExcursionEditor';
import { OutingEditor } from '../components/OutingEditor';
import { countries, getCountry } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { signInUrl } from '../lib/account';
import { countryPath } from '../lib/countryUrl';
import { excursionPath, type Excursion } from '../lib/profile';
import { useCountry } from '../lib/useCountry';

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
/** In place of a slug, to add one that isn't listed. */
const NEW = 'new';

/** Logs an outing: choose the park, then what was done there, or add it to the list. `?place=` or `?excursion=` chooses for them. */
export function LogPage() {
  const { canEdit, saveExcursion, saveOuting } = useAccount();
  const { getExcursion, getListed, getPlace, listedAt, loading, placesIn } = useData();
  const { pathname, search } = useLocation();
  const { code } = useCountry();
  const [params] = useSearchParams();
  const asked = params.get('excursion') ?? '';
  const [place, setPlace] = useState(asked.split('--')[0] || (params.get('place') ?? ''));
  const [slug, setSlug] = useState(asked);
  // Made here, so that sending it twice logs it once.
  const [id] = useState(() => crypto.randomUUID());
  /** Where to go once the form is gone, so it doesn't ask about unsaved changes. */
  const [goTo, setGoTo] = useState<string>();
  if (goTo) return <Navigate to={goTo} replace />;

  if (!canEdit) {
    return (
      <div className="page page--narrow">
        <h1>Log an outing</h1>
        <p>Only the site's owner can do this. If that's you, <a href={signInUrl(pathname + search)}>sign in</a>.</p>
      </div>
    );
  }

  const excursion = getListed(slug);
  const here = listedAt(place).sort(byName);
  const kinds: [string, Excursion[]][] = [['Hikes', here.filter((e) => e.type === 'hike')], ['Everything else', here.filter((e) => e.type !== 'hike')]];
  const { units } = getCountry(getPlace(place)?.country ?? code);

  return (
    <div className="page page--narrow">
      <h1>Log an outing</h1>
      <div className="editor">
        <div className="editor__fields">
          <label className="editor__wide">
            Park
            <select value={place} onChange={(e) => { setPlace(e.target.value); setSlug(''); }}>
              <option value="" disabled>Choose one</option>
              {/* The country being browsed comes first. */}
              {countries.toSorted((a, b) => Number(b.code === code) - Number(a.code === code)).map((c) => (
                <optgroup key={c.code} label={c.name}>
                  {placesIn(c.code).sort(byName).map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {place && (
            <label className="editor__wide">
              What I did
              <select value={excursion || slug === NEW ? slug : ''} onChange={(e) => setSlug(e.target.value)}>
                <option value="" disabled>Choose one</option>
                {kinds.filter(([, list]) => list.length).map(([label, list]) => (
                  <optgroup key={label} label={label}>
                    {list.map((e) => {
                      const years = getExcursion(e.slug)?.completed.join(', ');
                      return <option key={e.slug} value={e.slug}>{e.name}{years && ` (${years})`}</option>;
                    })}
                  </optgroup>
                ))}
                <option value={NEW}>Not listed? Add it…</option>
              </select>
            </label>
          )}
        </div>
        {loading && slug && !excursion && slug !== NEW && <p className="muted">Loading…</p>}
        {slug === NEW && (
          <ExcursionEditor
            key={place}
            place={place}
            excursion={null}
            units={units}
            onSave={async (added, before, after) => {
              const result = await saveExcursion(added, before, after);
              // Next, when they did it.
              if (result.status === 'saved') setSlug(added);
              return result;
            }}
            onClose={() => setSlug((now) => (now === NEW ? '' : now))}
          />
        )}
        {excursion && (
          <OutingEditor
            key={slug}
            excursion={excursion}
            outing={null}
            units={units}
            onSave={async (before, after) => {
              const result = await saveOuting(id, before, after);
              // To the outing itself, where photos can be added next.
              if (result.status === 'saved') setGoTo(`${excursionPath(excursion)}#outing-${id}`);
              return result;
            }}
            onClose={() => setGoTo((saved) => saved ?? (getPlace(place) ? `/places/${place}` : countryPath('/hikes', code)))}
          />
        )}
      </div>
    </div>
  );
}
