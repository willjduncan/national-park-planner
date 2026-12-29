import type { Company } from './profile';

/** What a guide section is about, from content/guide-types.json. */
export interface GuideType {
  id: string;
  name: string;
}

/** Practical advice on one part of a trip, the same for everyone. Each has text, links or both. */
export interface GuideSection {
  /** A guide type's id, or "other" for one with its own title. */
  type: string;
  title?: string;
  text?: string;
  links?: GuideLink[];
}

/** Such as a hut's booking page, or a shuttle company. */
export type GuideLink = Company & { note?: string };

/** Guides by the slug of the park or excursion they're about. */
export type Guides = Record<string, GuideSection[]>;

export const OTHER = 'other';

/** A guide has one section of each type, and one with each title of its own. */
export const sectionKey = (s: GuideSection) => (s.type === OTHER ? `${OTHER}:${s.title?.toLowerCase()}` : s.type);

/** In the same order on every page, with sections of its own last. */
export function inOrder(sections: GuideSection[], types: GuideType[]): GuideSection[] {
  const position = (s: GuideSection) => {
    const i = types.findIndex((t) => t.id === s.type);
    return i < 0 ? types.length : i;
  };
  return sections.toSorted((a, b) => position(a) - position(b));
}

/** "doc.govt.nz/huts" -> "https://doc.govt.nz/huts" */
export function webAddress(typed: string): string {
  const url = typed.trim();
  return !url || /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}

/** Trimmed, without empty parts or links, or null when nothing is left. */
export function tidySection({ type, title, text, links }: GuideSection): GuideSection | null {
  const kept = (links ?? [])
    .map((l) => ({ name: l.name.trim(), url: webAddress(l.url ?? ''), note: l.note?.trim() }))
    .filter((l) => l.name || l.url || l.note)
    // A link needs a name, so one without shows its site.
    .map((l) => ({ name: l.name || siteName(l.url), ...(l.url && { url: l.url }), ...(l.note && { note: l.note }) }));
  if (!text?.trim() && !kept.length) return null;
  return {
    type,
    ...(type === OTHER && { title: title?.trim() }),
    ...(text?.trim() && { text: text.trim() }),
    ...(kept.length && { links: kept }),
  };
}

function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** What is wrong with a tidied section, or null. The API checks the same things (api/src/Api/Models/Guide.cs). */
export function sectionProblem(section: GuideSection, others: GuideSection[]): string | null {
  if (section.type === OTHER && !section.title) return 'Give the section a title.';
  if (others.some((s) => sectionKey(s) === sectionKey(section))) return 'There is already a section with that title.';
  for (const l of section.links ?? []) {
    if (!l.name) return 'Give each link a name.';
    if (l.url && !(URL.canParse(l.url) && /^https?:$/.test(new URL(l.url).protocol))) return `The link for ${l.name} isn't a web address.`;
  }
  return null;
}

/** The guides if they're newer than `saved`, or null. */
export async function fetchNewerGuides(saved: Guides, init?: RequestInit): Promise<Guides | null> {
  try {
    const res = await fetch('/api/guides', init);
    if (!res.ok) return null;
    const current = (await res.json()) as Guides;
    if (!Object.values(current).every(Array.isArray)) return null;
    return canonical(current) === canonical(saved) ? null : current;
  } catch {
    return null;
  }
}

/** The same text for the same guides, whatever order their parts are in. */
const canonical = (guides: Guides) =>
  JSON.stringify(
    Object.keys(guides).sort().map((slug) => [
      slug,
      guides[slug].map((s) => [s.type, s.title, s.text, s.links?.map((l) => [l.name, l.url, l.note])]),
    ]),
  );
