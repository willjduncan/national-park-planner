import { useId } from 'react';

interface Props {
  value: number | undefined;
  onChange: (rating: number | undefined) => void;
}

/** A rating of 1 to 5 stars, or none. */
export function StarsField({ value, onChange }: Readonly<Props>) {
  const name = useId();
  return (
    <fieldset className="stars editor__wide">
      <legend>Rating</legend>
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className={n <= (value ?? 0) ? 'is-on' : undefined}>
          <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} aria-label={`${n} of 5`} />
          <span aria-hidden="true">★</span>
        </label>
      ))}
      {value !== undefined && <button type="button" className="link-button" onClick={() => onChange(undefined)}>Clear</button>}
    </fieldset>
  );
}
