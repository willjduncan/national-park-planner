/** What a tip or link is about, from content/tip-categories.json. */
export interface TipCategory {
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
}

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

/** "doc.govt.nz/huts" -> "https://doc.govt.nz/huts" */
export function webAddress(typed: string): string {
  const url = typed.trim();
  return !url || /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}

/** Trimmed, without empty parts. */
export function tidyTip({ kind, category, heading, text, link }: TipContent): TipContent {
  const url = webAddress(link?.url ?? '');
  // A link needs a name, so one without shows its site.
  const name = link?.name.trim() || siteName(url);
  return {
    kind,
    category,
    ...(category === OTHER && heading?.trim() && { heading: heading.trim() }),
    ...(text?.trim() && { text: text.trim() }),
    ...((name || url) && { link: { name, url } }),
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
  if (link && !(URL.canParse(link.url) && /^https?:$/.test(new URL(link.url).protocol))) return "The link isn't a web address.";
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
    Object.keys(tips).sort().map((slug) => [slug, tips[slug].map((t) => [t.id, t.kind, t.category, t.heading, t.text, t.link?.name, t.link?.url])]),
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
