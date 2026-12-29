import { useId, useState, type SubmitEvent } from 'react';
import type { SaveProblem as Problem, SaveResult } from '../lib/account';
import { OTHER, sectionProblem, tidySection, type GuideLink, type GuideSection } from '../lib/guide';
import { useUnsaved } from '../lib/unsaved';
import { GuideSectionBody } from './Guide';
import { SaveProblem } from './SaveProblem';

interface Props {
  /** Null to add one. */
  section: GuideSection | null;
  type: string;
  /** The park or excursion. */
  about: string;
  others: GuideSection[];
  onSave: (before: GuideSection | null, after: GuideSection | null) => Promise<SaveResult<GuideSection | null>>;
  onClose: () => void;
}

/** Edits one section of a guide: its text, and any number of links. */
export function GuideEditor({ section, type, about, others, onSave, onClose }: Readonly<Props>) {
  const id = useId();
  // Kept from when editing started, even if newer data arrives meanwhile.
  const [before, setBefore] = useState(section);
  const [title, setTitle] = useState(section?.title ?? '');
  const [text, setText] = useState(section?.text ?? '');
  const [links, setLinks] = useState<(GuideLink & { key: number })[]>(() => (section?.links ?? []).map((l, key) => ({ ...l, key })));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem<GuideSection | null>>();

  const draft = tidySection({ type, title, text, links });
  const dirty = JSON.stringify(draft) !== JSON.stringify(before && tidySection(before)) || (type === OTHER && title !== (before?.title ?? ''));
  useUnsaved(dirty);

  const changeLink = (key: number, change: Partial<GuideLink>) => setLinks((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));

  async function save(after: GuideSection | null) {
    setSaving(true);
    setProblem(undefined);
    const result = await onSave(before, after);
    setSaving(false);
    if (result.status === 'saved') return onClose();
    setProblem(result);
    // They have now seen the other version, so saving again replaces it.
    if (result.status === 'conflict') setBefore(result.current);
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    const message = draft ? sectionProblem(draft, others) : 'Add some text or a link, or remove the section.';
    if (draft && !message) void save(draft);
    else setProblem({ status: 'failed', message: message! });
  }

  return (
    <form className="editor" onSubmit={submit} noValidate>
      <fieldset className="editor__fields" disabled={saving}>
        {type === OTHER && (
          <label>
            Title
            <input value={title} maxLength={60} autoFocus placeholder="Such as Tide times" onChange={(e) => setTitle(e.target.value)} />
          </label>
        )}
        <label htmlFor={id} className="visually-hidden">Advice for {about}</label>
        <textarea id={id} rows={5} maxLength={5000} value={text} autoFocus={type !== OTHER} onChange={(e) => setText(e.target.value)} />

        {links.map((l, n) => (
          <fieldset key={l.key} className="link-fields">
            <legend className="visually-hidden">Link {n + 1}</legend>
            <label>Name<input value={l.name} maxLength={120} placeholder="Such as Holly Hut" onChange={(e) => changeLink(l.key, { name: e.target.value })} /></label>
            <label>Web address<input value={l.url ?? ''} maxLength={2000} inputMode="url" autoCapitalize="none" spellCheck={false} onChange={(e) => changeLink(l.key, { url: e.target.value })} /></label>
            <label className="link-fields__note">Note (optional)<input value={l.note ?? ''} maxLength={500} onChange={(e) => changeLink(l.key, { note: e.target.value })} /></label>
            <button type="button" className="link-button" onClick={() => setLinks((all) => all.filter((x) => x.key !== l.key))}>
              Remove<span className="visually-hidden"> {l.name || `link ${n + 1}`}</span> link
            </button>
          </fieldset>
        ))}
        {links.length < 30 && (
          <button type="button" className="link-button" onClick={() => setLinks((all) => [...all, { key: Math.max(-1, ...all.map((l) => l.key)) + 1, name: '' }])}>
            + Add a link
          </button>
        )}
      </fieldset>

      <SaveProblem
        problem={problem}
        showCurrent={(current) => <blockquote>{current ? <GuideSectionBody section={current} /> : 'Nothing: the section was removed.'}</blockquote>}
      />

      <p className="editor__actions">
        <button type="submit" className="button" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="link-button" disabled={saving} onClick={onClose}>Cancel</button>
        {before && (
          <button type="button" className="link-button" disabled={saving} onClick={() => window.confirm('Remove this section?') && void save(null)}>Remove section</button>
        )}
        <span className="muted">Anyone can read this.</span>
      </p>
    </form>
  );
}
