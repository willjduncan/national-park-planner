/**
 * Effort score from the NPS Shenandoah hiking difficulty formula:
 * sqrt(elevation gain in feet × 2 × round-trip miles).
 */
export function effortScore(miles: number, gainFt: number | undefined): number | null {
  if (gainFt === undefined) return null;
  return Math.round(Math.sqrt(gainFt * 2 * miles));
}

export const effortBands = [
  { max: 50, label: 'Easy' },
  { max: 100, label: 'Moderate' },
  { max: 150, label: 'Hard' },
  { max: 200, label: 'Very hard' },
  { max: Infinity, label: 'Brutal' },
] as const;

export type EffortBand = (typeof effortBands)[number]['label'];

export function effortBand(score: number | null): EffortBand | null {
  if (score === null) return null;
  return effortBands.find((b) => score < b.max)!.label;
}
