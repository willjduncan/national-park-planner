import { useState } from 'react';
import { guideTypes, sectionName } from '../data/content';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { OTHER, sectionKey, type GuideSection } from '../lib/guide';
import { GuideEditor } from './GuideEditor';
import { Notes } from './Notes';

interface Props {
  /** The slug of a park or an excursion. */
  slug: string;
  name: string;
}

/** Practical advice, such as getting there and camping. Shows nothing to readers when there isn't any. */
export function Guide({ slug, name }: Readonly<Props>) {
  const { guideFor } = useData();
  const { canEdit, saveGuide } = useAccount();
  /** The key of the section being edited, or the type of one being added. */
  const [editing, setEditing] = useState<{ key: string } | { add: string }>();
  const sections = guideFor(slug);
  const unused = guideTypes.filter((t) => !sections.some((s) => s.type === t.id));
  const close = () => setEditing(undefined);

  const editor = (section: GuideSection | null, type: string) => (
    <GuideEditor
      section={section}
      type={type}
      about={name}
      others={sections.filter((s) => s !== section)}
      onSave={(before, after) => saveGuide(slug, before, after)}
      onClose={close}
    />
  );

  return (
    <>
      {sections.map((s) => {
        const key = sectionKey(s);
        return (
          <section key={key}>
            <h2>{sectionName(s)}</h2>
            {editing && 'key' in editing && editing.key === key ? editor(s, s.type) : (
              <>
                <GuideSectionBody section={s} />
                {canEdit && (
                  <button type="button" className="link-button" onClick={() => setEditing({ key })}>
                    Edit<span className="visually-hidden"> {sectionName(s)}</span>
                  </button>
                )}
              </>
            )}
          </section>
        );
      })}

      {canEdit && (editing && 'add' in editing ? (
        <section>
          <h2>{editing.add === OTHER ? 'New section' : sectionName({ type: editing.add })}</h2>
          {editor(null, editing.add)}
        </section>
      ) : !editing && (
        <p>
          <select
            className="add-section"
            aria-label={`Add a section to the guide to ${name}`}
            value=""
            onChange={(e) => setEditing({ add: e.target.value })}
          >
            <option value="" disabled>+ Add a guide section</option>
            {unused.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value={OTHER}>Other…</option>
          </select>
        </p>
      ))}
    </>
  );
}

export function GuideSectionBody({ section: { text, links } }: Readonly<{ section: GuideSection }>) {
  return (
    <>
      {text && <Notes text={text} />}
      {links && (
        <ul className="guide-links">
          {links.map((l, n) => (
            <li key={n}>
              {l.url ? <a href={l.url} target="_blank" rel="noreferrer">{l.name} ↗</a> : <strong>{l.name}</strong>}
              {l.note && <span className="guide-links__note">{l.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
