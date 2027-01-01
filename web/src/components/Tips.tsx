import { useState } from 'react';
import { Link } from 'react-router-dom';
import { activities, getCountry, tipCategories } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { countrySlug } from '../lib/countries';
import { countryPath } from '../lib/countryUrl';
import type { Excursion } from '../lib/profile';
import { activityOf, groupTips, shownOn, type Tip, type TipContent, type TipKind } from '../lib/tips';
import { Notes } from './Notes';
import { TipEditor } from './TipEditor';

interface Props {
  /** The slug of a country, a park or an excursion. */
  slug: string;
}

/** What helps someone go there: links to open first, then advice to read. */
export function Tips({ slug }: Readonly<Props>) {
  return (
    <>
      <TipSection slug={slug} kind="link" title="Useful links" />
      <TipSection slug={slug} kind="tip" title="Tips" />
    </>
  );
}

/** One kind, by category, such as getting there and camping. Shows nothing to readers when there isn't any. */
function TipSection({ slug, kind, title }: Readonly<Props & { kind: TipKind; title: string }>) {
  const { tipsFor } = useData();
  const { canEdit, saveTip } = useAccount();
  /** The id of the tip being edited. A new one gets its id here, so that sending it twice adds it once. */
  const [editing, setEditing] = useState<string>();
  const tips = tipsFor(slug).filter((t) => t.kind === kind);
  if (!tips.length && !canEdit) return null;

  const editor = (id: string, tip: Tip | null) => (
    <TipEditor key={id} slug={slug} kind={kind} tip={tip} onSave={(before, after) => saveTip(id, before, after)} onClose={() => setEditing(undefined)} />
  );
  const adding = editing !== undefined && !tips.some((t) => t.id === editing);

  return (
    <section>
      <h2>{title}</h2>
      {groupTips(tips, tipCategories).map((g) => (
        <div key={g.name} className={`tips tips--${kind}`}>
          <h3>{g.name}</h3>
          <ul>
            {g.tips.map((t) => (
              <li key={t.id}>
                {editing === t.id ? editor(t.id, t) : (
                  <>
                    <TipBody tip={t} />
                    {/* One at a time: opening another would drop what's been typed. */}
                    {canEdit && !editing && (
                      <button type="button" className="link-button" onClick={() => setEditing(t.id)}>
                        Edit<span className="visually-hidden"> this {kind}</span>
                      </button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {adding && editor(editing, null)}
      {canEdit && !editing && (
        <button type="button" className="link-button" onClick={() => setEditing(crypto.randomUUID())}>+ Add a {kind}</button>
      )}
    </section>
  );
}

interface SharedProps {
  /** The park or country they're about. */
  name: string;
  tips: Tip[];
  /** Where all of them are, and are edited. */
  to: string;
  linkText: string;
  /** Whether closures and safety advice start open. */
  openFirst?: boolean;
}

/** Links and tips kept somewhere else, by category. Each category opens on its own. */
function SharedTips({ name, tips, to, linkText, openFirst }: Readonly<SharedProps>) {
  // Links to open first, as in the sections above.
  const groups = groupTips([...tips.filter((t) => t.kind === 'link'), ...tips.filter((t) => t.kind === 'tip')], tipCategories);
  return (
    <section>
      <h2>For all of {name}</h2>
      {groups.map((g) => (
        <details key={g.name} className="shared-tips" open={openFirst && g.tips[0].category === 'before-you-go'}>
          <summary><h3>{g.name}</h3> <span className="muted">({g.tips.length})</span></summary>
          <ul>
            {g.tips.map((t) => <li key={t.id}><TipBody tip={t} /></li>)}
          </ul>
        </details>
      ))}
      <p><Link to={to}>{linkText}</Link></p>
    </section>
  );
}

type Shown = Pick<Excursion, 'place' | 'type' | 'style'>;

const suits = (excursion: Shown) => (tip: Tip) => shownOn(tip, tipCategories, activities).includes(activityOf(excursion));

/** The park's links and tips that suit this kind of excursion. They're kept, and edited, on the park. */
export function ParkTips({ excursion }: Readonly<{ excursion: Shown }>) {
  const { getPlace, tipsFor } = useData();
  const { canEdit } = useAccount();
  const place = getPlace(excursion.place);
  const all = tipsFor(excursion.place);
  if (!place || !all.length) return null;
  return (
    <SharedTips
      name={place.name}
      tips={all.filter(suits(excursion))}
      to={`/places/${place.slug}#tips`}
      linkText={canEdit ? 'Edit on the park page' : `All links and tips for ${place.name}`}
      openFirst
    />
  );
}

/** The country's links and tips: all of them on a park's page, or those that suit an excursion. They're edited on the country's list of parks. */
export function CountryTips({ code, excursion }: Readonly<{ code: string; excursion?: Shown }>) {
  const { tipsFor } = useData();
  const { canEdit } = useAccount();
  const country = getCountry(code);
  const name = country.nameInText ?? country.name;
  const all = tipsFor(countrySlug(code));
  const tips = excursion ? all.filter(suits(excursion)) : all;
  if (!tips.length) return null;
  return (
    <SharedTips
      name={name}
      tips={tips}
      to={`${countryPath('/', code)}#tips`}
      linkText={canEdit ? `Edit on the ${country.name} page` : `All links and tips for ${name}`}
    />
  );
}

export function TipBody({ tip: { kind, text, link } }: Readonly<{ tip: TipContent }>) {
  const anchor = link && <a href={link.url} target="_blank" rel="noreferrer">{link.name} ↗</a>;
  if (kind === 'link') return <p className="notes">{anchor}{text && <> – {text}</>}</p>;
  return (
    <>
      {text && <Notes text={text} />}
      {anchor && <p>{anchor}</p>}
    </>
  );
}
