import { useState } from 'react';
import { excursionTypes } from '../data/content';
import { useData } from '../data/useData';
import type { SaveResult } from '../lib/account';
import {
  excursionForm,
  excursionProblem,
  hikeStyles,
  readExcursion,
  routeTypes,
  tidyExcursion,
  timeIn,
  type ExcursionContent,
  type ExcursionForm,
  type HikeStyle,
  type RouteType,
} from '../lib/excursions';
import { monthNames } from '../lib/months';
import type { Excursion } from '../lib/profile';
import { slugify } from '../lib/slugify';
import { distance, elevation, type Units } from '../lib/units';
import { EditorForm } from './EditorForm';

interface Props {
  /** The park's slug. */
  place: string;
  /** Null to add one. */
  excursion: Excursion | null;
  units: Units;
  onSave: (slug: string, before: ExcursionContent | null, after: ExcursionContent | null) => Promise<SaveResult<ExcursionContent | null>>;
  onClose: () => void;
}

/** Adds or edits a hike or anything else there is to do. These are the facts, the same for everyone. */
export function ExcursionEditor({ place, excursion, units, onSave, onClose }: Readonly<Props>) {
  const { getListed } = useData();
  const [saved] = useState(() => excursion && tidyExcursion(excursion));
  const [form, setForm] = useState(() => excursionForm(saved, units));
  const update = (patch: Partial<ExcursionForm>) => setForm((f) => ({ ...f, ...patch }));
  const isHike = form.type === 'hike';
  const time = timeIn(form);
  // It keeps its address when it's renamed.
  const slugOf = (e: ExcursionContent) => excursion?.slug ?? `${place}--${slugify(e.name)}`;

  function problemWith(draft: ExcursionContent) {
    const problem = excursionProblem(draft);
    if (problem || excursion) return problem;
    if (!slugify(draft.name)) return 'Use some letters or numbers in the name.';
    return getListed(slugOf(draft)) ? "That's already listed here. Choose it from the list instead." : null;
  }

  const routeFields = (
    <>
      <label>
        Distance ({distance.unit(units)})
        <input value={form.distance} inputMode="decimal" onChange={(e) => update({ distance: e.target.value })} />
      </label>
      <label>
        Climb ({elevation.unit(units)})
        <input value={form.climb} inputMode="decimal" onChange={(e) => update({ climb: e.target.value })} />
      </label>
      <label>
        Route
        <select value={form.route} onChange={(e) => update({ route: e.target.value as RouteType | '' })}>
          <option value="">Not sure</option>
          {Object.entries(routeTypes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
    </>
  );

  return (
    <EditorForm
      value={saved}
      draft={readExcursion(form, units, saved)}
      problemWith={problemWith}
      onSave={(before, after) => onSave(slugOf((after ?? before)!), before, after)}
      onClose={onClose}
      showCurrent={(e) => [e.name, e.miles !== undefined && distance.format(e.miles, units), e.gainFt !== undefined && `${elevation.format(e.gainFt, units)} climb`, e.route && routeTypes[e.route]].filter(Boolean).join(' · ')}
      confirmRemove={`Delete ${saved?.name}? It will no longer be listed for anyone.`}
    >
      <label className="editor__wide">
        Name
        <input value={form.name} maxLength={120} autoFocus={!excursion} placeholder="Such as Hurricane Hill" onChange={(e) => update({ name: e.target.value })} />
      </label>
      <label>
        Activity
        <select value={form.type} onChange={(e) => update({ type: e.target.value })}>
          {excursionTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      {isHike && (
        <>
          <label>
            Kind of hike
            <select value={form.style} onChange={(e) => update({ style: e.target.value as HikeStyle })}>
              {Object.entries(hikeStyles).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          {routeFields}
          <p className="editor__wide muted">Use the listed distance and climb. For point to point, that's one way.</p>
        </>
      )}
      <label className="editor__wide">
        AllTrails link (optional)
        <input value={form.alltrails} maxLength={2000} inputMode="url" autoCapitalize="none" spellCheck={false} onChange={(e) => update({ alltrails: e.target.value })} />
      </label>

      <details className="editor__wide">
        <summary>{isHike ? 'Months, permit and time' : 'Distance, months, permit and time'}</summary>
        <div className="editor__fields">
          {!isHike && routeFields}
          {time.hours && (
            <label>
              Hours it takes
              <input value={form.hours} inputMode="decimal" onChange={(e) => update({ hours: e.target.value })} />
            </label>
          )}
          {time.days && (
            <label>
              Days it usually takes
              <input value={form.days} maxLength={20} placeholder="Such as 4 or 3-4" onChange={(e) => update({ days: e.target.value })} />
            </label>
          )}
          <label>
            Permit or booking
            <input value={form.permit} maxLength={300} placeholder="Such as Seasonal lottery" onChange={(e) => update({ permit: e.target.value })} />
          </label>
          <fieldset className="editor__choices editor__wide">
            <legend>Best months (none means any time)</legend>
            {monthNames.map((name, i) => (
              <label key={name} className="editor__check">
                <input type="checkbox" checked={form.months.includes(i + 1)} onChange={(e) => update({ months: e.target.checked ? [...form.months, i + 1] : form.months.filter((m) => m !== i + 1) })} /> {name}
              </label>
            ))}
          </fieldset>
          <label className="editor__wide">
            Another guide, if AllTrails doesn't have it
            <input value={form.guide} maxLength={2000} inputMode="url" autoCapitalize="none" spellCheck={false} onChange={(e) => update({ guide: e.target.value })} />
          </label>
        </div>
      </details>
    </EditorForm>
  );
}
