import { useState } from 'react';
import type { SaveResult } from '../lib/account';
import { localToday, outingForm, outingProblem, readOuting, stars, tidyOuting, whenDone, type OutingContent, type OutingForm } from '../lib/outings';
import type { Excursion } from '../lib/profile';
import { distance, elevation, type Units } from '../lib/units';
import { EditorForm } from './EditorForm';
import { StarsField } from './StarsField';

interface Props {
  excursion: Excursion;
  /** Null to log a new one. */
  outing: OutingContent | null;
  units: Units;
  onSave: (before: OutingContent | null, after: OutingContent | null) => Promise<SaveResult<OutingContent | null>>;
  onClose: () => void;
}

/** Logs or edits one time the person did an excursion: when, how it went, and what differed from the listed route. */
export function OutingEditor({ excursion, outing, units, onSave, onClose }: Readonly<Props>) {
  const today = localToday();
  const [saved] = useState(() => outing && tidyOuting(outing));
  const [form, setForm] = useState(() => outingForm(saved, units, today));
  const update = (patch: Partial<OutingForm>) => setForm((f) => ({ ...f, ...patch }));
  const listed = [
    excursion.miles !== undefined && distance.format(excursion.miles, units),
    excursion.gainFt !== undefined && `${elevation.format(excursion.gainFt, units)} of climbing`,
  ].filter(Boolean).join(' with ');

  return (
    <EditorForm
      value={saved}
      draft={readOuting(form, excursion, units, saved)}
      problemWith={(draft) => outingProblem(draft, today)}
      onSave={onSave}
      onClose={onClose}
      showCurrent={(o) => <OutingSummary outing={o} units={units} />}
      confirmRemove="Delete this outing and its review? Your photos and your visit to the park stay."
    >
      {form.exact ? (
        <label>
          Date
          <input type="date" value={form.date} max={today} onChange={(e) => update({ date: e.target.value })} />
        </label>
      ) : (
        <label>
          Year
          <input value={form.year} inputMode="numeric" maxLength={4} onChange={(e) => update({ year: e.target.value })} />
        </label>
      )}
      <p className="editor__beside">
        <button
          type="button"
          className="link-button"
          onClick={() => update(form.exact ? { exact: false, year: form.date.slice(0, 4) || form.year } : { exact: true })}
        >
          {form.exact ? 'I only know the year' : 'I know the date'}
        </button>
      </p>
      <label className="editor__check editor__wide">
        <input type="checkbox" checked={form.partial} onChange={(e) => update({ partial: e.target.checked })} /> I didn't finish it
      </label>
      <StarsField value={form.rating} onChange={(rating) => update({ rating })} />
      <label className="editor__wide">
        Review
        <textarea rows={6} maxLength={10_000} value={form.notes} autoFocus={outing !== null} onChange={(e) => update({ notes: e.target.value })} />
      </label>

      <details className="editor__wide" open={Boolean(saved?.miles !== undefined || saved?.company)}>
        <summary>Distance and company</summary>
        <div className="editor__fields">
          <p className="editor__wide muted">Only fill in the distance and climb if yours were different.{listed && ` It's listed as ${listed}.`}</p>
          <label>
            My distance ({distance.unit(units)})
            <input value={form.distance} inputMode="decimal" onChange={(e) => update({ distance: e.target.value })} />
          </label>
          <label>
            My climb ({elevation.unit(units)})
            <input value={form.climb} inputMode="decimal" onChange={(e) => update({ climb: e.target.value })} />
          </label>
          <label>
            Company I went with
            <input value={form.companyName} maxLength={120} onChange={(e) => update({ companyName: e.target.value })} />
          </label>
          <label>
            Its website
            <input value={form.companyUrl} maxLength={2000} inputMode="url" autoCapitalize="none" spellCheck={false} onChange={(e) => update({ companyUrl: e.target.value })} />
          </label>
        </div>
      </details>
    </EditorForm>
  );
}

function OutingSummary({ outing: o, units }: Readonly<{ outing: OutingContent; units: Units }>) {
  const facts = [
    whenDone(o),
    o.partial && 'not finished',
    o.rating && stars(o.rating),
    o.miles !== undefined && distance.format(o.miles, units),
    o.gainFt !== undefined && `${elevation.format(o.gainFt, units)} climb`,
    o.company?.name,
  ].filter(Boolean);
  return <>{facts.join(' · ')}{o.notes && `\n${o.notes}`}</>;
}
