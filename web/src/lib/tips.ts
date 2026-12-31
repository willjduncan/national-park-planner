import type { Excursion } from './profile';
import { isWebAddress, webAddress } from './webAddress';

/** What a tip or link is about, from content/tip-categories.json. */
export interface TipCategory {
  id: string;
  name: string;
  /** The activities whose pages also show a park's tips about this. Missing means all of them. */
  showOn?: string[];
}

/** What a park's tips can be shown for: every type of excursion, with hikes in two. */
export interface Activity {
  id: string;
  name: string;
}

/** A link is something to open. A tip is something to read. */
export type TipKind = 'link' | 'tip';

/** A useful link or a piece of advice about a park or an excursion, the same for everyone. */
export interface TipContent {
  kind: TipKind;
  /** A category's id, or "other" for one with its own heading. */
  category: string;
  heading?: string;
  /** The advice, or a short note on a link. */
  text?: string;
  /** Such as a hut's booking page, or a shuttle company. A tip can have one too. */
  link?: { name: string; url: string };
  /** For a park's tip: the activities whose pages show it too. Missing follows its category, and empty means none. */
  showOn?: string[];
}

/** With the slug of the park or excursion it's about, which can change. */
export type PlacedTip = TipContent & { slug: string };

export type Tip = TipContent & { id: string };

/** Tips in order, by the slug of the park or excursion they're about. */
export type Tips = Record<string, Tip[]>;

export const OTHER = 'other';

/** The same categories in the same order on every page, then the tips with their own headings. */
export function groupTips(tips: Tip[], categories: TipCategory[]): { name: string; tips: Tip[] }[] {
  const groups = new Map(categories.map((c) => [c.id, { name: c.name, tips: [] as Tip[] }]));
  for (const tip of tips) {
    const name = tip.heading ?? tip.category;
    const key = tip.category === OTHER ? `${OTHER}:${name.toLowerCase()}` : tip.category;
    if (!groups.has(key)) groups.set(key, { name, tips: [] });
    groups.get(key)!.tips.push(tip);
  }
  return [...groups.values()].filter((g) => g.tips.length > 0);
}

/** Short walks don't need advice on huts, so hikes are in two. */
export function activityOf({ type, style }: Pick<Excursion, 'type' | 'style'>): string {
  if (type !== 'hike') return type;
  return style === 'overnight' || style === 'multi-day' ? 'overnight-hike' : 'day-hike';
}

/** The activities a park's tip shows on, in the same order as `activities`. */
export function shownOn({ category, showOn }: Pick<TipContent, 'category' | 'showOn'>, categories: TipCategory[], activities: Activity[]): string[] {
  const ids = showOn ?? categories.find((c) => c.id === category)?.showOn;
  return activities.map((a) => a.id).filter((id) => !ids || ids.includes(id));
}

/** Turns one activity on or off. The result is undefined when it's what the category says, so that the tip follows it from then on. */
export function toggleShownOn(tip: Pick<TipContent, 'category' | 'showOn'>, id: string, categories: TipCategory[], activities: Activity[]): string[] | undefined {
  const now = shownOn(tip, categories, activities);
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
  const usual = shownOn({ category: tip.category }, categories, activities);
  return next.length === usual.length && usual.every((x) => next.includes(x)) ? undefined : next;
}

/** An excursion's slug is its park's, plus "--" and a name. */
export const isParkSlug = (slug: string) => !slug.includes('--');

/** Trimmed, without empty parts. */
export function tidyTip({ kind, category, heading, text, link, showOn }: TipContent): TipContent {
  const url = webAddress(link?.url ?? '');
  // A link needs a name, so one without shows its site.
  const name = link?.name.trim() || siteName(url);
  return {
    kind,
    category,
    ...(category === OTHER && heading?.trim() && { heading: heading.trim() }),
    ...(text?.trim() && { text: text.trim() }),
    ...((name || url) && { link: { name, url } }),
    // In the API's order, so the same activities compare as equal.
    ...(showOn && { showOn: showOn.toSorted() }),
  };
}

function siteName(url: string): string {
  return URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : '';
}

/** What is wrong with a tidied tip, or null. The API checks the same things (api/src/Api/Models/Tip.cs). */
export function tipProblem({ kind, category, heading, text, link }: TipContent): string | null {
  if (!category) return 'Choose a category.';
  if (category === OTHER && !heading) return 'Add a heading.';
  if (kind === 'link' && !link) return 'Add the web address.';
  if (kind === 'tip' && !text) return 'Write the tip.';
  if (link && !isWebAddress(link.url)) return "The link isn't a web address.";
  return null;
}

/** The tips if they're newer than `saved`, or null. */
export async function fetchNewerTips(saved: Tips, init?: RequestInit): Promise<Tips | null> {
  try {
    const res = await fetch('/api/tips', init);
    if (!res.ok) return null;
    const current = (await res.json()) as Tips;
    if (!Object.values(current).every(Array.isArray)) return null;
    return canonical(current) === canonical(saved) ? null : current;
  } catch {
    return null;
  }
}

/** The same text for the same tips, whatever order their parts are in. */
const canonical = (tips: Tips) =>
  JSON.stringify(
    Object.keys(tips).sort().map((slug) => [slug, tips[slug].map((t) => [t.id, t.kind, t.category, t.heading, t.text, t.link?.name, t.link?.url, t.showOn])]),
  );

/** The tips with one added (no such id yet), changed, or removed (null). */
export function withTip(tips: Tips, slug: string, id: string, content: TipContent | null): Tips {
  const list = tips[slug] ?? [];
  if (!content) return { ...tips, [slug]: list.filter((t) => t.id !== id) };
  const tip = { id, ...content };
  const old = list.find((t) => t.id === id);
  // One that is new to its category goes last there.
  return { ...tips, [slug]: old?.category === tip.category ? list.map((t) => (t.id === id ? tip : t)) : [...list.filter((t) => t.id !== id), tip] };
}
