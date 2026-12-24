import { describe, expect, it } from 'vitest';
import { getList, recordVisit, setKey, slugify } from './frontmatter';

const unvisited = '---\nname: Olympic\nvisited: false\nphotos: []\n---\nNotes: keep me';

describe('frontmatter edits', () => {
  it('replaces a key or inserts it before another, leaving the body alone', () => {
    expect(setKey(unvisited, 'visited', 'true')).toContain('visited: true\nphotos: []\n---\nNotes: keep me');
    expect(setKey(unvisited, 'rank', '9', 'photos')).toContain('rank: 9\nphotos: []');
    expect(setKey(unvisited, 'Notes', 'x')).toContain('Notes: x\n---\nNotes: keep me');
  });

  it('marks a first visit and ranks it last', () => {
    const md = recordVisit(unvisited, 2027, 38);
    expect(md).toContain('visited: true');
    expect(md).toContain('rank: 39');
    expect(getList(md, 'yearsVisited')).toEqual(['2027']);
  });

  it('adds a return visit once and keeps the rank', () => {
    const md = recordVisit(recordVisit(recordVisit(unvisited, 2027, 38), 2021, 50), 2021, 50);
    expect(md).toContain('rank: 39');
    expect(getList(md, 'yearsVisited')).toEqual(['2021', '2027']);
  });
});

it('slugifies names with accents and apostrophes', () => {
  expect(slugify("Devil's Garden")).toBe('devils-garden');
  expect(slugify('Mount ʻAlava')).toBe('mount-alava');
  expect(slugify('Pīpīwai Trail')).toBe('pipiwai-trail');
});
