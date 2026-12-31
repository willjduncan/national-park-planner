import { useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { OutingEditor } from '../components/OutingEditor';
import { countries, getCountry, listedExcursion, listedExcursions } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { signInUrl } from '../lib/account';
import { countryPath } from '../lib/countryUrl';
import { excursionPath, type Excursion } from '../lib/profile';
import { useCountry } from '../lib/useCountry';

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const parksWithExcursions = new Set(listedExcursions.map((e) => e.place));

/** Logs an outing: choose the park, then what was done there. `?place=` or `?excursion=` chooses for them. */
export function LogPage() {
  const { canEdit, saveOuting } = useAccount();
  const { getExcursion, getPlace, placesIn } = useData();
  const { pathname, search } = useLocation();
  const { code } = useCountry();
  const [params] = useSearchParams();
  const asked = listedExcursion(params.get('excursion') ?? '');
  const [place, setPlace] = useState(asked?.place ?? params.get('place') ?? '');
  const [slug, setSlug] = useState(asked?.slug ?? '');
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

  const excursion = listedExcursion(slug);
  const here = listedExcursions.filter((e) => e.place === place).sort(byName);
  const kinds: [string, Excursion[]][] = [['Hikes', here.filter((e) => e.type === 'hike')], ['Everything else', here.filter((e) => e.type !== 'hike')]];
  const country = getPlace(place)?.country ?? code;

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
                  {placesIn(c.code).filter((p) => parksWithExcursions.has(p.slug)).sort(byName).map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {place && (
            <label className="editor__wide">
              What I did
              <select value={slug} onChange={(e) => setSlug(e.target.value)}>
                <option value="" disabled>Choose one</option>
                {kinds.filter(([, list]) => list.length).map(([label, list]) => (
                  <optgroup key={label} label={label}>
                    {list.map((e) => {
                      const years = getExcursion(e.slug)?.completed.join(', ');
                      return <option key={e.slug} value={e.slug}>{e.name}{years && ` (${years})`}</option>;
                    })}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
        </div>
        {excursion && (
          <OutingEditor
            excursion={excursion}
            outing={null}
            units={getCountry(country).units}
            onSave={async (before, after) => {
              const result = await saveOuting(id, before, after);
              if (result.status === 'saved') setGoTo(excursionPath(excursion));
              return result;
            }}
            onClose={() => setGoTo((saved) => saved ?? (getPlace(place) ? `/places/${place}` : countryPath('/hikes', code)))}
          />
        )}
      </div>
    </div>
  );
}
