import { describe, expect, it } from 'vitest';
import { fromExcursionRows, mergeExcursions, published, sent, toExcursionRows } from './excursions';
import { ExcursionsSchema, type Excursions } from './schema';

const listed: Excursions = {
  'zion--angels-landing': { name: 'Angels Landing', type: 'hike', style: 'day-hike', route: 'out-and-back', miles: 4.8, gainFt: 1699, days: '1-2', bestMonths: [10, 11, 12, 1] },
  'zion--tour': { name: 'Tour', type: 'tour', permit: 'Book ahead' },
  'us--monument-valley': { name: 'Monument Valley', type: 'tour', area: 'Navajo Nation', regions: ['Utah', 'Arizona'], location: { lat: 36.98, lng: -110.1 } },
};
const byHand: Excursions = { 'zion--new': { name: 'New', type: 'tour', unsent: true } };

describe('excursions in storage', () => {
  it('lose nothing on the way there and back', () => {
    const rows = toExcursionRows(listed, 'u1', 'now');
    expect(rows[0]).toMatchObject({ partitionKey: 'zion', rowKey: 'zion--angels-landing', bestMonths: '10,11,12,1', createdBy: 'u1' });
    expect(rows[2]).toMatchObject({ partitionKey: 'us', regions: '["Utah","Arizona"]', lat: 36.98 });
    expect(rows[2]).not.toHaveProperty('location');
    expect(fromExcursionRows(rows)).toEqual(listed);
    expect(toExcursionRows(byHand, 'u1', 'now')[0]).not.toHaveProperty('unsent');
  });

  it('are backed up without bringing back deleted ones, or dropping ones not sent yet', () => {
    const stored = { 'zion--tour': { ...listed['zion--tour'], name: 'Renamed' } };
    expect(mergeExcursions({ ...listed, ...byHand }, stored)).toEqual({ ...stored, ...byHand });
    expect(sent(byHand)).toEqual({ 'zion--new': { name: 'New', type: 'tour' } });
  });

  it('are the only ones built into the site, so none show up and then vanish', () => {
    expect(published({ ...listed, ...byHand })).toEqual(listed);
  });
});

it.each(['zion', 'zion--', 'Zion--a', 'zion--a--b', 'zion--a-'])('rejects the slug %s', (slug) => {
  expect(ExcursionsSchema.safeParse({ [slug]: listed['zion--tour'] }).success).toBe(false);
});
