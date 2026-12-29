import { useState } from 'react';
import { tipCategories } from '../data/content';
import type { SaveResult } from '../lib/account';
import { OTHER, tidyTip, tipProblem, type Tip, type TipContent, type TipKind } from '../lib/tips';
import { EditorForm } from './EditorForm';
import { TipBody } from './Tips';

interface Props {
  kind: TipKind;
  /** Null to add one. */
  tip: Tip | null;
  onSave: (before: TipContent | null, after: TipContent | null) => Promise<SaveResult<TipContent | null>>;
  onClose: () => void;
}

/** Adds or edits one link with a short note, or one tip that may have a link. */
export function TipEditor({ kind, tip, onSave, onClose }: Readonly<Props>) {
  const [saved] = useState(() => tip && tidyTip(tip));
  const [category, setCategory] = useState(tip?.category ?? '');
  const [heading, setHeading] = useState(tip?.heading ?? '');
  const [text, setText] = useState(tip?.text ?? '');
  const [linkName, setLinkName] = useState(tip?.link?.name ?? '');
  const [url, setUrl] = useState(tip?.link?.url ?? '');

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
      draft={tidyTip({ kind, category, heading, text, link: { name: linkName, url } })}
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
    </EditorForm>
  );
}
