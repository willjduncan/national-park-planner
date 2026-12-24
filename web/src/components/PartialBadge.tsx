/** Marks a hike I started but didn't finish: a half-filled circle. */
export function PartialBadge({ label = false }: Readonly<{ label?: boolean }>) {
  return (
    <span className="partial" title="Partially completed">
      <svg viewBox="0 0 16 16" width="14" height="14" role="img" aria-label="Partially completed">
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M8 1.5a6.5 6.5 0 0 0 0 13z" fill="currentColor" />
      </svg>
      {label && <span aria-hidden="true">Partially completed</span>}
    </span>
  );
}
