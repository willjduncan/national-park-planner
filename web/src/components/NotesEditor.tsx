import { useEffect, useId, useState, type SubmitEvent } from 'react';
import { useBlocker, useLocation } from 'react-router-dom';
import { signInUrl, type Editable, type SaveResult } from '../lib/account';

const MAX_LENGTH = 10_000;
const same = (a: Editable, b: Editable) => (a.notes ?? '') === (b.notes ?? '') && a.rating === b.rating;

interface Props {
  value: Editable;
  /** What the notes are about, for screen readers. */
  about: string;
  withRating?: boolean;
  onSave: (before: Editable, after: Editable) => Promise<SaveResult>;
  onClose: () => void;
}

/** Edits the notes, and maybe the rating, of a visit or an outing. Show one at a time: only one can guard unsaved changes. */
export function NotesEditor({ value, about, withRating = false, onSave, onClose }: Readonly<Props>) {
  const id = useId();
  const { pathname, search } = useLocation();
  // Kept from when editing started, even if newer data arrives meanwhile.
  const [before, setBefore] = useState(value);
  const [notes, setNotes] = useState(value.notes ?? '');
  const [rating, setRating] = useState(value.rating);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Exclude<SaveResult, { status: 'saved' }>>();
  const draft: Editable = { notes, rating };
  const dirty = !same(draft, before);

  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Leave without saving your changes?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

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
      <label htmlFor={id} className="visually-hidden">Notes on {about}</label>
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

      <div role="alert">
        {problem?.status === 'failed' && <p className="editor__problem">{problem.message}</p>}
        {problem?.status === 'signed-out' && (
          <p className="editor__problem">
            Your sign-in has expired. <a href={signInUrl(pathname + search)} target="_blank" rel="noreferrer">Sign in again in a new tab</a>, then save here.
          </p>
        )}
        {problem?.status === 'conflict' && (
          <div className="editor__problem">
            <p>This was changed somewhere else. It now says:</p>
            <blockquote>{problem.current.notes ?? 'No notes'}</blockquote>
            {withRating && <p>Rating: {problem.current.rating ?? 'none'}</p>}
            <p>Saving again replaces that with your version.</p>
          </div>
        )}
      </div>

      <p className="editor__actions">
        <button type="submit" className="button" disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" className="link-button" disabled={saving} onClick={onClose}>Cancel</button>
        <span className="muted">Anyone can read this.</span>
      </p>
    </form>
  );
}
