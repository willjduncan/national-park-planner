import { useState } from 'react';
import { tipCategories } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { groupTips, type Tip, type TipContent, type TipKind } from '../lib/tips';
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
    <TipEditor key={id} kind={kind} tip={tip} onSave={(before, after) => saveTip(slug, id, before, after)} onClose={() => setEditing(undefined)} />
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
