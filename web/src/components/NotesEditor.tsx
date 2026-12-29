import { useId, useState, type SubmitEvent } from 'react';
import type { Editable, SaveProblem as Problem, SaveResult } from '../lib/account';
import { useUnsaved } from '../lib/unsaved';
import { SaveProblem } from './SaveProblem';

const MAX_LENGTH = 10_000;
const same = (a: Editable, b: Editable) => (a.notes ?? '') === (b.notes ?? '') && a.rating === b.rating;

interface Props {
  value: Editable;
  /** For screen readers, such as "Review of Angels Landing". */
  label: string;
  withRating?: boolean;
  onSave: (before: Editable, after: Editable) => Promise<SaveResult<Editable>>;
  onClose: () => void;
}

/** Edits the notes, and maybe the rating, of a visit or an outing. */
export function NotesEditor({ value, label, withRating = false, onSave, onClose }: Readonly<Props>) {
  const id = useId();
  // Kept from when editing started, even if newer data arrives meanwhile.
  const [before, setBefore] = useState(value);
  const [notes, setNotes] = useState(value.notes ?? '');
  const [rating, setRating] = useState(value.rating);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem<Editable>>();
  const draft: Editable = { notes, rating };
  const dirty = !same(draft, before);

  useUnsaved(dirty);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    setSaving(true);
    setProblem(undefined);
    const result = await onSave(before, draft);
    setSaving(false);
    if (result.status === 'saved') return onClose();
    setProblem(result);
    // They have now seen the other version, so saving again replaces it.
    if (result.status === 'conflict') setBefore(result.current);
  }

  return (
    <form className="editor" onSubmit={submit}>
      <label htmlFor={id} className="visually-hidden">{label}</label>
      <textarea id={id} rows={8} maxLength={MAX_LENGTH} value={notes} disabled={saving} autoFocus onChange={(e) => setNotes(e.target.value)} />

      {withRating && (
        <fieldset className="stars" disabled={saving}>
          <legend>Rating</legend>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className={n <= (rating ?? 0) ? 'is-on' : undefined}>
              <input type="radio" name={`${id}-rating`} checked={rating === n} onChange={() => setRating(n)} aria-label={`${n} of 5`} />
              <span aria-hidden="true">★</span>
            </label>
          ))}
          {rating !== undefined && <button type="button" className="link-button" onClick={() => setRating(undefined)}>Clear</button>}
        </fieldset>
      )}

      <SaveProblem
        problem={problem}
        showCurrent={(current) => (
          <>
            <blockquote>{current.notes ?? 'Nothing'}</blockquote>
            {withRating && <p>Rating: {current.rating ?? 'none'}</p>}
          </>
        )}
      />

      <p className="editor__actions">
        <button type="submit" className="button" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="link-button" disabled={saving} onClick={onClose}>Cancel</button>
        <span className="muted">Anyone can read this.</span>
      </p>
    </form>
  );
}
