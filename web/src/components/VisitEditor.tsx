import { useState } from 'react';
import type { SaveResult } from '../lib/account';
import { localToday } from '../lib/outings';
import { readYears, tidyVisit, visitProblem, type VisitContent } from '../lib/visits';
import { EditorForm } from './EditorForm';

interface Props {
  /** Null to add one. */
  visit: VisitContent | null;
  onSave: (before: VisitContent | null, after: VisitContent | null) => Promise<SaveResult<VisitContent | null>>;
  onClose: () => void;
}

/** Edits when the person visited a park, and their take on it. */
export function VisitEditor({ visit, onSave, onClose }: Readonly<Props>) {
  const today = localToday();
  const [saved] = useState(() => visit && tidyVisit(visit));
  const [years, setYears] = useState(() => (saved ? saved.years.join(', ') : today.slice(0, 4)));
  const [notes, setNotes] = useState(saved?.notes ?? '');

  return (
    <EditorForm
      value={saved}
      draft={tidyVisit({ years: readYears(years), notes })}
      problemWith={(draft) => visitProblem(draft, today)}
      onSave={onSave}
      onClose={onClose}
      showCurrent={(v) => <>{v.years.join(', ') || 'No years'}{v.notes && `\n${v.notes}`}</>}
      confirmRemove="Delete this visit? The park goes back on the list of ones to see."
    >
      <label className="editor__wide">
        Years I went
        <input value={years} placeholder="Such as 2021, 2026" autoFocus={!visit} onChange={(e) => setYears(e.target.value)} />
      </label>
      <label className="editor__wide">
        My take
        <textarea rows={8} maxLength={10_000} value={notes} autoFocus={visit !== null} onChange={(e) => setNotes(e.target.value)} />
      </label>
    </EditorForm>
  );
}
