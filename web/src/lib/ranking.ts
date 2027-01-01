import type { Visit } from './profile';

/** The parks someone has been to in one country, favorite first. Parks that are tied share a group, in order of slug. */
export type Ranking = string[][];

export const rankingOf = (visits: Pick<Visit, 'place' | 'rank'>[]): Ranking =>
  [...new Set(visits.map((v) => v.rank))]
    .sort((a, b) => a - b)
    .map((rank) => tie(visits.filter((v) => v.rank === rank).map((v) => v.place)));

export const sameRanking = (a: Ranking, b: Ranking) => JSON.stringify(a) === JSON.stringify(b);

const tie = (places: string[]) => [...places].sort();

/** Puts a park at an index in the list, as when it's dropped there. Between two parks that are tied, it joins them. */
export function moveTo(ranking: Ranking, place: string, index: number): Ranking {
  if (ranking.flat().indexOf(place) === index) return ranking;
  const rest = ranking.map((group) => group.filter((p) => p !== place)).filter((group) => group.length > 0);
  let start = 0;
  for (const [i, group] of rest.entries()) {
    if (index <= start) return rest.toSpliced(i, 0, [place]);
    if (index < start + group.length) return rest.with(i, tie([...group, place]));
    start += group.length;
  }
  return [...rest, [place]];
}

/** Moves a park past the one next to it, or past all of them if those are tied. A park that's tied leaves the tie instead. */
export function step(ranking: Ranking, place: string, by: -1 | 1): Ranking {
  const i = ranking.findIndex((group) => group.includes(place));
  const others = ranking[i].filter((p) => p !== place);
  if (others.length) return ranking.toSpliced(i, 1, ...(by < 0 ? [[place], others] : [others, [place]]));
  const next = ranking[i + by];
  return next ? ranking.with(i, next).with(i + by, [place]) : ranking;
}

/** Ties a park with the one above it in the list, or separates them if they are tied. */
export function toggleTie(ranking: Ranking, place: string): Ranking {
  const i = ranking.findIndex((group) => group.includes(place));
  const at = ranking[i].indexOf(place);
  if (at > 0) return ranking.toSpliced(i, 1, ranking[i].slice(0, at), ranking[i].slice(at));
  return i > 0 ? ranking.toSpliced(i - 1, 2, tie([...ranking[i - 1], ...ranking[i]])) : ranking;
}

/** Someone's order, with the parks that are in `current`: a visit may have been added or removed since they started. New ones go last. */
export function withParksOf(ranking: Ranking, current: Ranking): Ranking {
  const [had, has] = [new Set(ranking.flat()), new Set(current.flat())];
  return [
    ...ranking.map((group) => group.filter((p) => has.has(p))).filter((group) => group.length > 0),
    ...current.map((group) => group.filter((p) => !had.has(p))).filter((group) => group.length > 0),
  ];
}
