import type { EffortBand } from '../data/content';

export function EffortBadge({ band, score }: Readonly<{ band: EffortBand | null; score?: number | null }>) {
  if (!band) return null;
  return (
    <span
      className={`effort effort--${band.replace(' ', '-').toLowerCase()}`}
      title={score == null ? undefined : `Effort score ${score}: √(gain × 2 × miles)`}
    >
      {band}
    </span>
  );
}
