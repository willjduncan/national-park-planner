import { useState } from 'react';
import { activities, countries, tipCategories } from '../data/content';
import { useData } from '../data/useData';
import type { SaveResult } from '../lib/account';
import { countrySlug, placeOf } from '../lib/countries';
import { isShared, OTHER, shownOn, tidyTip, tipProblem, toggleShownOn, type PlacedTip, type Tip, type TipKind } from '../lib/tips';
import { EditorForm } from './EditorForm';
import { TipBody } from './Tips';

interface Props {
  /** The country, park or excursion it's on, or will be. */
  slug: string;
  kind: TipKind;
  /** Null to add one. */
  tip: Tip | null;
  onSave: (before: PlacedTip | null, after: PlacedTip | null) => Promise<SaveResult<PlacedTip | null>>;
  onClose: () => void;
}

/** Adds or edits one link with a short note, or one tip that may have a link. */
export function TipEditor({ slug, kind, tip, onSave, onClose }: Readonly<Props>) {
  const { getListed, getPlace, listedAt } = useData();
  const [saved] = useState(() => tip && { slug, ...tidyTip(tip) });
  const [target, setTarget] = useState(slug);
  const [category, setCategory] = useState(tip?.category ?? '');
  const [heading, setHeading] = useState(tip?.heading ?? '');
  const [text, setText] = useState(tip?.text ?? '');
  const [linkName, setLinkName] = useState(tip?.link?.name ?? '');
  const [url, setUrl] = useState(tip?.link?.url ?? '');

  const [showOn, setShowOn] = useState(tip?.showOn);

  const park = placeOf(slug);
  const country = countries.find((c) => countrySlug(c.code) === park);
  // From an excursion, only its park: the park's own page has the rest.
  const excursions = isShared(slug) ? listedAt(park) : [getListed(slug)!];
  const isCountry = country !== undefined && isShared(slug);
  const shown = shownOn({ category, showOn }, tipCategories, activities);
  const placeFields = (
    <>
      {!isCountry && <label className="editor__wide">
        About
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value={park}>All of {country ? (country.nameInText ?? country.name) : getPlace(park)?.name}</option>
          {excursions.map((e) => <option key={e.slug} value={e.slug}>Just {e.name}</option>)}
        </select>
      </label>}
      {isShared(target) && (
        <details className="editor__wide">
          <summary>
            {isCountry ? 'Shows on every park, and on' : 'Also shows on'}: {shown.length === activities.length ? 'every hike and activity here' : shown.length === 0 ? 'no other pages' : activities.filter((a) => shown.includes(a.id)).map((a) => a.name).join(', ')}
          </summary>
          <fieldset className="editor__choices">
            <legend className="visually-hidden">Also shows on</legend>
            {activities.map((a) => (
              <label key={a.id} className="editor__check">
                <input type="checkbox" checked={shown.includes(a.id)} onChange={() => setShowOn(toggleShownOn({ category, showOn }, a.id, tipCategories, activities))} /> {a.name}
              </label>
            ))}
          </fieldset>
        </details>
      )}
    </>
  );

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
    <EditorForm
      value={saved}
      draft={{ slug: target, ...tidyTip({ kind, category, heading, text, link: { name: linkName, url }, showOn: isShared(target) ? showOn : undefined }) }}
      problemWith={tipProblem}
      onSave={onSave}
      onClose={onClose}
      showCurrent={(current) => <TipBody tip={current} />}
      confirmRemove={`Delete this ${kind}?`}
    >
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
      {placeFields}
    </EditorForm>
  );
}
