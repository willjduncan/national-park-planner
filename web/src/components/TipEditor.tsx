import { useState, type SubmitEvent } from 'react';
import { tipCategories } from '../data/content';
import type { SaveProblem as Problem, SaveResult } from '../lib/account';
import { OTHER, tidyTip, tipProblem, type Tip, type TipContent, type TipKind } from '../lib/tips';
import { useUnsaved } from '../lib/unsaved';
import { SaveProblem } from './SaveProblem';
import { TipBody } from './Tips';

interface Props {
  kind: TipKind;
  /** Null to add one. */
  tip: Tip | null;
  onSave: (before: TipContent | null, after: TipContent | null) => Promise<SaveResult<TipContent | null>>;
  onClose: () => void;
}

const same = (a: TipContent, b: TipContent) => JSON.stringify(a) === JSON.stringify(b);

/** Adds or edits one link with a short note, or one tip that may have a link. */
export function TipEditor({ kind, tip, onSave, onClose }: Readonly<Props>) {
  // Kept from when editing started, even if newer data arrives meanwhile.
  const [before, setBefore] = useState<TipContent | null>(() => tip && tidyTip(tip));
  const [category, setCategory] = useState(tip?.category ?? '');
  const [heading, setHeading] = useState(tip?.heading ?? '');
  const [text, setText] = useState(tip?.text ?? '');
  const [linkName, setLinkName] = useState(tip?.link?.name ?? '');
  const [url, setUrl] = useState(tip?.link?.url ?? '');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem<TipContent | null>>();

  const draft = tidyTip({ kind, category, heading, text, link: { name: linkName, url } });
  const dirty = !same(draft, before ?? { kind, category: '' });
  useUnsaved(dirty);

  async function save(after: TipContent | null) {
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
    const message = tipProblem(draft);
    if (message) setProblem({ status: 'failed', message });
    else void save(draft);
  }

  const isLink = kind === 'link';
  const categoryFields = (
    <>
      <label>
        Category
        <select value={category} autoFocus={!isLink && !tip} onChange={(e) => setCategory(e.target.value)}>
          <option value="" disabled>Choose one</option>
          {tipCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value={OTHER}>Other…</option>
        </select>
      </label>
      {category === OTHER && (
        <label>
          Heading
          <input value={heading} maxLength={60} placeholder={isLink ? 'Such as Maps' : 'Such as Tide times'} onChange={(e) => setHeading(e.target.value)} />
        </label>
      )}
    </>
  );
  const webAddressInput = (
    <input value={url} maxLength={2000} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="Such as doc.govt.nz" autoFocus={isLink} onChange={(e) => setUrl(e.target.value)} />
  );
  const linkNameField = (label: string) => (
    <label>
      {label}
      <input value={linkName} maxLength={120} placeholder="Such as Holly Hut" onChange={(e) => setLinkName(e.target.value)} />
    </label>
  );

  return (
    <form
      className="editor"
      noValidate
      onSubmit={submit}
      // What was wrong may be fixed now. A conflict stays, because it shows the other version.
      onChange={() => problem?.status === 'failed' && setProblem(undefined)}
    >
      {/* Switches everything off while saving. */}
      <fieldset className="editor__fields" disabled={saving}>
        {isLink ? (
          <>
            <label className="editor__wide">
              Web address
              {webAddressInput}
            </label>
            {linkNameField('Name')}
            {categoryFields}
            <label className="editor__wide">
              Short note (optional)
              <textarea rows={2} maxLength={300} value={text} placeholder="Such as what it's for, or when to book" onChange={(e) => setText(e.target.value)} />
            </label>
          </>
        ) : (
          <>
            {categoryFields}
            <label className="editor__wide">
              Tip
              <textarea rows={4} maxLength={2000} value={text} autoFocus={tip !== null} onChange={(e) => setText(e.target.value)} />
            </label>
            <label>
              Link (optional)
              {webAddressInput}
            </label>
            {linkNameField('Link name')}
          </>
        )}
      </fieldset>

      <SaveProblem
        problem={problem}
        showCurrent={(current) => <blockquote>{current ? <TipBody tip={current} /> : `Nothing: the ${kind} was removed.`}</blockquote>}
      />

      <p className="editor__actions">
        <button type="submit" className="button" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="link-button" disabled={saving} onClick={onClose}>Cancel</button>
        {before && (
          <button type="button" className="link-button" disabled={saving} onClick={() => window.confirm(`Remove this ${kind}?`) && void save(null)}>Remove</button>
        )}
        <span className="muted">Anyone can read this.</span>
      </p>
    </form>
  );
}
