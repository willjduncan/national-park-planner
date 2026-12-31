/** Months are numbers from 1 to 12, because seasons differ between countries. */
export const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const next = (month: number) => (month % 12) + 1;

/** Without repeats, and with a stretch over New Year kept together: 10, 11, 12, 1, 2. The API does the same (api/src/Api/Models/Excursion.cs). */
export function sortMonths(months: number[]): number[] {
  const all = new Set(months);
  let first = 1;
  if (all.size < 12 && all.has(1)) while (all.has(first === 1 ? 12 : first - 1)) first = first === 1 ? 12 : first - 1;
  const place = (m: number) => (m - first + 12) % 12;
  return [...all].sort((a, b) => place(a) - place(b));
}

/** "October to May", or "March to May, September to November". */
export function formatMonths(months: number[]): string {
  if (new Set(months).size === 12) return 'All year';
  const stretches: number[][] = [];
  for (const m of sortMonths(months)) {
    const last = stretches.at(-1);
    if (last && next(last.at(-1)!) === m) last.push(m);
    else stretches.push([m]);
  }
  return stretches.map((s) => (s.length === 1 ? [s[0]] : [s[0], s.at(-1)!]).map((m) => monthNames[m - 1]).join(' to ')).join(', ');
}
