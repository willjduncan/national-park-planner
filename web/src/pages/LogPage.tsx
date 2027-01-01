import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { ExcursionEditor } from '../components/ExcursionEditor';
import { OutingEditor } from '../components/OutingEditor';
import { OwnerOnly } from '../components/OwnerOnly';
import { countries, countryOfPlace, getCountry } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { countrySlug, placeOf } from '../lib/countries';
import { countryPath } from '../lib/countryUrl';
import { excursionPath, type Excursion } from '../lib/profile';
import { useCountry } from '../lib/useCountry';

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
/** In place of a slug, to add one that isn't listed. */
const NEW = 'new';

/** Logs an outing: choose the park, or a country for what's outside its parks, then what was done there, or add it to the list. `?place=` or `?excursion=` chooses for them. */
export function LogPage() {
  const { saveExcursion, saveOuting } = useAccount();
  const { getExcursion, getListed, getPlace, listedAt, loading, placesIn } = useData();
  const { code } = useCountry();
  const [params] = useSearchParams();
  const asked = params.get('excursion') ?? '';
  const [place, setPlace] = useState(placeOf(asked) || (params.get('place') ?? ''));
  const [slug, setSlug] = useState(asked);
  // Made here, so that sending it twice logs it once.
  const [id] = useState(() => crypto.randomUUID());
  /** Where to go once the form is gone, so it doesn't ask about unsaved changes. */
  const [goTo, setGoTo] = useState<string>();
  if (goTo) return <Navigate to={goTo} replace />;

  const excursion = getListed(slug);
  const here = listedAt(place).sort(byName);
  const kinds: [string, Excursion[]][] = [['Hikes', here.filter((e) => e.type === 'hike')], ['Everything else', here.filter((e) => e.type !== 'hike')]];
  const { units } = getCountry(countryOfPlace(place) ?? code);

  return (
    <OwnerOnly title="Log an outing">
      <div className="editor">
        <div className="editor__fields">
          <label className="editor__wide">
            Where
            <select value={place} onChange={(e) => { setPlace(e.target.value); setSlug(''); }}>
              <option value="" disabled>Choose one</option>
              {/* The country being browsed comes first. */}
              {countries.toSorted((a, b) => Number(b.code === code) - Number(a.code === code)).map((c) => (
                <optgroup key={c.code} label={c.name}>
                  <option value={countrySlug(c.code)}>Outside the national parks</option>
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
    </OwnerOnly>
  );
}
