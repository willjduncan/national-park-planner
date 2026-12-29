import { useState, type ReactNode, type SubmitEvent } from 'react';
import type { SaveProblem as Problem, SaveResult } from '../lib/account';
import { useUnsaved } from '../lib/unsaved';
import { SaveProblem } from './SaveProblem';

interface Props<T> {
  /** What is saved now, tidied like `draft`. Null to add something new. */
  value: T | null;
  /** What the fields say, tidied. */
  draft: T;
  /** What is wrong with the draft, or null. The API checks the same things. */
  problemWith: (draft: T) => string | null;
  /** No `before` adds it, and no `after` removes it. */
  onSave: (before: T | null, after: T | null) => Promise<SaveResult<T | null>>;
  onClose: () => void;
  /** Shows the version that was saved somewhere else. */
  showCurrent: (current: T) => ReactNode;
  /** The question to ask before removing it. */
  confirmRemove: string;
  /** The fields. */
  children: ReactNode;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Adds, edits or removes one thing. It never overwrites a change the person hasn't seen, or drops what they typed without asking. */
export function EditorForm<T>({ value, draft, problemWith, onSave, onClose, showCurrent, confirmRemove, children }: Readonly<Props<T>>) {
  // Kept from when editing started, even if newer data arrives meanwhile.
  const [before, setBefore] = useState(value);
  const [blank] = useState(draft);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem<T | null>>();
  const dirty = !same(draft, before ?? blank);
  useUnsaved(dirty);

  async function save(after: T | null) {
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
    const message = problemWith(draft);
    if (message) setProblem({ status: 'failed', message });
    else void save(draft);
  }

  return (
    <form
      className="editor"
      noValidate
      onSubmit={submit}
      // What was wrong may be fixed now. A conflict stays, because it shows the other version.
      onChange={() => problem?.status === 'failed' && setProblem(undefined)}
    >
      {/* Switches everything off while saving. */}
      <fieldset className="editor__fields" disabled={saving}>{children}</fieldset>

      <SaveProblem
        problem={problem}
        showCurrent={(current) => <blockquote>{current ? showCurrent(current) : 'Nothing: it was removed.'}</blockquote>}
      />

      <p className="editor__actions">
        <button type="submit" className="button" disabled={saving || (before !== null && !dirty)}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="link-button" disabled={saving} onClick={onClose}>Cancel</button>
        {before && (
          <button type="button" className="link-button" disabled={saving} onClick={() => window.confirm(confirmRemove) && void save(null)}>Delete</button>
        )}
        <span className="muted">Anyone can read this.</span>
      </p>
    </form>
  );
}
