import { useState } from 'react';
import { Link } from 'react-router-dom';
import { activities, tipCategories } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import type { Excursion } from '../lib/profile';
import { activityOf, groupTips, shownOn, type Tip, type TipContent, type TipKind } from '../lib/tips';
import { Notes } from './Notes';
import { TipEditor } from './TipEditor';

interface Props {
  /** The slug of a park or an excursion. */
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

/** The park's links and tips that suit this kind of excursion. They're kept, and edited, on the park. */
export function ParkTips({ excursion }: Readonly<{ excursion: Pick<Excursion, 'place' | 'type' | 'style'> }>) {
  const { getPlace, tipsFor } = useData();
  const { canEdit } = useAccount();
  const place = getPlace(excursion.place);
  const all = tipsFor(excursion.place);
  if (!place || !all.length) return null;

  const activity = activityOf(excursion);
  const tips = all.filter((t) => shownOn(t, tipCategories, activities).includes(activity));
  // Links to open first, as in the sections above.
  const groups = groupTips([...tips.filter((t) => t.kind === 'link'), ...tips.filter((t) => t.kind === 'tip')], tipCategories);
  return (
    <section>
      <h2>For all of {place.name}</h2>
      {groups.map((g) => (
        // Closures and safety advice go in this one.
        <details key={g.name} className="park-tips" open={g.tips[0].category === 'before-you-go'}>
          <summary><h3>{g.name}</h3> <span className="muted">({g.tips.length})</span></summary>
          <ul>
            {g.tips.map((t) => <li key={t.id}><TipBody tip={t} /></li>)}
          </ul>
        </details>
      ))}
      <p><Link to={`/places/${place.slug}#tips`}>{canEdit ? 'Edit on the park page' : `All links and tips for ${place.name}`}</Link></p>
    </section>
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
