import { describe, expect, it } from 'vitest';
import { TipsSchema, type Tips } from './schema';
import { addIds, dropIds, fromTipRows, mergeTips, toTipRows } from './tips';

const written: Tips = {
  zion: [{ category: 'camping', text: 'Book early' }, { category: 'booking', link: { name: 'NPS', url: 'https://example.com' } }],
  'zion--narrows': [{ category: 'other', heading: 'Tides', text: 'Low tide only' }],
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
    const more = addIds({ zion: [...tips.zion, { category: 'gear', text: 'Poles' }] }, () => 'new');
    expect(toTipRows(more.tips, more.added, rows, 'u1', 'now')).toMatchObject([{ rowKey: 'new', position: 4000 }]);
  });

  it('are backed up without bringing back removed ones, or dropping ones not sent yet', () => {
    const unsent = { category: 'gear', text: 'Poles' };
    const file = { ...tips, arches: [unsent] };
    expect(mergeTips(file, { zion: [tips.zion[1]] })).toEqual({ zion: [tips.zion[1]], arches: [unsent] });
  });
});

describe('a tip', () => {
  it.each([
    ['an unknown category', { category: 'parking', text: 'x' }],
    ['nothing in it', { category: 'camping' }],
    ['"other" but no heading', { category: 'other', text: 'x' }],
    ['a heading it does not need', { category: 'camping', heading: 'Mine', text: 'x' }],
    ['a link that is not a web address', { category: 'camping', link: { name: 'x', url: 'javascript:alert(1)' } }],
  ])('is rejected with %s', (_, tip) => {
    expect(TipsSchema.safeParse({ zion: [tip] }).success).toBe(false);
  });
});
