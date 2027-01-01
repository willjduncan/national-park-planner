import { describe, expect, it } from 'vitest';
import { TipsSchema, type Tips } from './schema';
import { addIds, dropIds, fromTipRows, mergeTips, publishedTips, toTipRows } from './tips';

const written: Tips = {
  zion: [{ kind: 'tip', category: 'camping', text: 'Book early' }, { kind: 'link', category: 'booking', link: { name: 'NPS', url: 'https://example.com' } }],
  'zion--narrows': [{ kind: 'tip', category: 'other', heading: 'Tides', text: 'Low tide only' }],
  arches: [{ kind: 'tip', category: 'camping', text: 'Hot', showOn: ['day-hike', 'tour'] }, { kind: 'tip', category: 'camping', text: 'Only here', showOn: [] }],
};
let n = 0;
const { tips, added } = addIds(written, () => `7f3c0000-0000-4000-8000-00000000000${++n}`);
const rows = toTipRows(tips, added, [], 'u1', '2026-12-29T09:00:00Z');

describe('tips in storage', () => {
  it('lose nothing on the way there and back', () => {
    expect(fromTipRows(rows)).toEqual(tips);
    expect(fromTipRows(rows)).toMatchObject(written);
  });

  it('are added once, after the ones already there', () => {
    expect(addIds(tips, () => 'never').added).toEqual([]);
    expect(dropIds(tips, new Set(added))).toEqual(written);
    expect(dropIds(tips, new Set())).toEqual(tips);
    const more = addIds({ zion: [...tips.zion, { kind: 'tip', category: 'gear', text: 'Poles' }] }, () => 'new');
    expect(toTipRows(more.tips, more.added, rows, 'u1', 'now')).toMatchObject([{ rowKey: 'new', position: 6000 }]);
  });

  it('are the only ones built into the site', () => {
    expect(publishedTips({ ...tips, arches: written.arches, zion: [...tips.zion, ...written.zion] })).toEqual({ zion: tips.zion, 'zion--narrows': tips['zion--narrows'] });
  });

  it('are backed up without bringing back removed ones, or dropping ones not sent yet', () => {
    const unsent: Tips[string][number] = { kind: 'tip', category: 'gear', text: 'Poles' };
    const file = { ...tips, arches: [unsent] };
    expect(mergeTips(file, { zion: [tips.zion[1]] })).toEqual({ zion: [tips.zion[1]], arches: [unsent] });
  });
});

describe('a tip', () => {
  it.each([
    ['an unknown category', { kind: 'tip', category: 'parking', text: 'x' }],
    ['no kind', { category: 'camping', text: 'x' }],
    ['nothing in it', { kind: 'tip', category: 'camping' }],
    ['only a link', { kind: 'tip', category: 'camping', link: { name: 'x', url: 'https://example.com' } }],
    ['no link, when it is one', { kind: 'link', category: 'camping', text: 'x' }],
    ['a long note on a link', { kind: 'link', category: 'camping', text: 'x'.repeat(301), link: { name: 'x', url: 'https://example.com' } }],
    ['"other" but no heading', { kind: 'tip', category: 'other', text: 'x' }],
    ['a heading it does not need', { kind: 'tip', category: 'camping', heading: 'Mine', text: 'x' }],
    ['an unknown activity', { kind: 'tip', category: 'camping', text: 'x', showOn: ['hike'] }],
    ['a link that is not a web address', { kind: 'link', category: 'camping', link: { name: 'x', url: 'javascript:alert(1)' } }],
  ])('is rejected with %s', (_, tip) => {
    expect(TipsSchema.safeParse({ zion: [tip] }).success).toBe(false);
  });
});
