import { useState } from 'react';
import { tipCategories } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { groupTips, type Tip, type TipContent } from '../lib/tips';
import { Notes } from './Notes';
import { TipEditor } from './TipEditor';

interface Props {
  /** The slug of a park or an excursion. */
  slug: string;
}

/** Practical advice by category, such as getting there and camping. Shows nothing to readers when there isn't any. */
export function Tips({ slug }: Readonly<Props>) {
  const { tipsFor } = useData();
  const { canEdit, saveTip } = useAccount();
  /** The id of the tip being edited. A new one gets its id here, so that sending it twice adds it once. */
  const [editing, setEditing] = useState<string>();
  const tips = tipsFor(slug);
  if (!tips.length && !canEdit) return null;

  const editor = (id: string, tip: Tip | null) => (
    <TipEditor key={id} tip={tip} onSave={(before, after) => saveTip(slug, id, before, after)} onClose={() => setEditing(undefined)} />
  );
  const adding = editing !== undefined && !tips.some((t) => t.id === editing);

  return (
    <section>
      <h2>Tips</h2>
      {groupTips(tips, tipCategories).map((g) => (
        <div key={g.name} className="tips">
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
                        Edit<span className="visually-hidden"> this tip</span>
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
        <button type="button" className="link-button" onClick={() => setEditing(crypto.randomUUID())}>+ Add a tip</button>
      )}
    </section>
  );
}

export function TipBody({ tip: { text, link } }: Readonly<{ tip: TipContent }>) {
  return (
    <>
      {link && <p><a href={link.url} target="_blank" rel="noreferrer">{link.name} ↗</a></p>}
      {text && <Notes text={text} />}
    </>
  );
}
