/** Tips and useful links on countries, parks and excursions: content/tips.json, and rows in Azure Table Storage. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TipsSchema, type Tips } from './schema';
import { STEP, type Row } from './storage';

const tipsFile = join(import.meta.dirname, '../../content/tips.json');
export const TIPS_TABLE = 'Tips';

export const loadTips = (): Tips => TipsSchema.parse(JSON.parse(readFileSync(tipsFile, 'utf8')));

/** Sorted, so that a change shows up in git as only that change. */
export function saveTips(tips: Tips): void {
  const sorted = Object.fromEntries(Object.entries(tips).filter(([, t]) => t.length).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(tipsFile, `${JSON.stringify(TipsSchema.parse(sorted), null, 2)}\n`);
}

/**
 * Gives an id to each tip that has none, which are the ones written by hand and not in storage yet.
 * The rest came from storage, so if one isn't there any more, it was removed on the site.
 */
export function addIds(tips: Tips, newId: () => string): { tips: Tips; added: string[] } {
  const added: string[] = [];
  const withIds = Object.entries(tips).map(([slug, list]) => [
    slug,
    list.map((t) => {
      if (t.id) return t;
      added.push(newId());
      return { id: added.at(-1), ...t };
    }),
  ]);
  return { tips: Object.fromEntries(withIds), added };
}

/** Takes these ids off again, for tips that didn't reach storage. */
export const dropIds = (tips: Tips, ids: Set<string>): Tips =>
  Object.fromEntries(Object.entries(tips).map(([slug, list]) => [slug, list.map(({ id, ...t }) => (id && !ids.has(id) ? { id, ...t } : t))]));

/** Rows for the tips with these ids. New ones go after the others in storage. */
export function toTipRows(tips: Tips, ids: string[], existing: Row[], userId: string, now: string): Row[] {
  const wanted = new Set(ids);
  let position = Math.max(0, ...existing.map((r) => Number(r.position)));
  return Object.entries(tips).flatMap(([slug, list]) =>
    list
      .filter((t) => wanted.has(t.id!))
      .map((t) => ({
        partitionKey: slug,
        rowKey: t.id!,
        kind: t.kind,
        category: t.category,
        ...(t.heading && { heading: t.heading }),
        ...(t.text && { text: t.text }),
        ...(t.link && { linkName: t.link.name, linkUrl: t.link.url }),
        // Empty is not the same as missing: it shows on no other pages.
        ...(t.showOn && { showOn: t.showOn.join(',') }),
        position: (position += STEP),
        createdBy: userId,
        createdAt: now,
      })),
  );
}

export function fromTipRows(rows: Row[]): Tips {
  const tips: Tips = {};
  const inOrder = rows.toSorted((a, b) => Number(a.position) - Number(b.position) || (a.rowKey < b.rowKey ? -1 : 1));
  for (const r of inOrder) {
    (tips[r.partitionKey] ??= []).push({
      id: r.rowKey,
      kind: r.kind as Tips[string][number]['kind'],
      category: r.category as string,
      ...('heading' in r && { heading: r.heading as string }),
      ...('text' in r && { text: r.text as string }),
      ...('linkUrl' in r && { link: { name: r.linkName as string, url: r.linkUrl as string } }),
      ...('showOn' in r && { showOn: (r.showOn as string).split(',').filter(Boolean) }),
    });
  }
  return tips;
}

/** Only the tips in storage. */
export const publishedTips = (tips: Tips): Tips =>
  Object.fromEntries(Object.entries(tips).map(([slug, list]) => [slug, list.filter((t) => t.id)] as const).filter(([, list]) => list.length));

/** What's in storage, plus tips written by hand that aren't there yet. */
export function mergeTips(file: Tips, stored: Tips): Tips {
  const merged = structuredClone(stored);
  for (const [slug, list] of Object.entries(file)) {
    const unsent = list.filter((t) => !t.id);
    if (unsent.length) merged[slug] = [...(merged[slug] ?? []), ...unsent];
  }
  return merged;
}
