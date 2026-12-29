import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchNewerGuides, inOrder, sectionProblem, tidySection, webAddress } from './guide';

const types = [{ id: 'getting-there', name: 'Getting there' }, { id: 'camping', name: 'Camping and huts' }];
const link = (over: object) => ({ name: '', ...over });

it('shows sections in the same order everywhere, with its own last', () => {
  const sections = [{ type: 'other', title: 'Tides' }, { type: 'camping' }, { type: 'other', title: 'Art' }, { type: 'getting-there' }];
  expect(inOrder(sections, types).map((s) => s.title ?? s.type)).toEqual(['getting-there', 'camping', 'Tides', 'Art']);
});

it('completes a web address', () => {
  expect(webAddress(' doc.govt.nz/huts ')).toBe('https://doc.govt.nz/huts');
  expect(webAddress('http://a.nz')).toBe('http://a.nz');
  expect(webAddress('')).toBe('');
});

describe('tidySection', () => {
  it('leaves out what is empty', () => {
    expect(tidySection({ type: 'camping', text: ' Huts ', links: [link({}), link({ name: ' DOC ', url: 'doc.govt.nz', note: ' ' })] }))
      .toEqual({ type: 'camping', text: 'Huts', links: [{ name: 'DOC', url: 'https://doc.govt.nz' }] });
    expect(tidySection({ type: 'camping', text: ' ', links: [link({})] })).toBeNull();
  });

  it('names a link after its site when it has no name', () => {
    expect(tidySection({ type: 'camping', links: [link({ url: 'www.doc.govt.nz/huts' })] })?.links).toEqual([{ name: 'doc.govt.nz', url: 'https://www.doc.govt.nz/huts' }]);
  });
});

describe('sectionProblem', () => {
  it.each([
    [{ type: 'other', text: 'x' }, /title/],
    [{ type: 'other', title: 'TIDES', text: 'x' }, /already/],
    [{ type: 'camping', links: [{ name: 'x', url: 'javascript:alert(1)' }] }, /web address/],
    [{ type: 'camping', links: [{ name: '', note: 'x' }] }, /name/],
  ])('catches %j', (section, message) => {
    expect(sectionProblem(section, [{ type: 'other', title: 'Tides' }])).toMatch(message);
  });

  it('accepts a good one', () => {
    expect(sectionProblem({ type: 'camping', links: [{ name: 'x', url: 'https://a.nz' }] }, [])).toBeNull();
  });
});

describe('fetchNewerGuides', () => {
  const saved = { zion: [{ type: 'camping', text: 'x' }], arches: [{ type: 'camping', text: 'y' }] };
  const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
  afterEach(() => vi.unstubAllGlobals());

  it('returns only changed guides', async () => {
    answer({ arches: saved.arches, zion: [{ text: 'x', type: 'camping' }] });
    expect(await fetchNewerGuides(saved)).toBeNull();
    answer({ zion: saved.zion });
    expect(await fetchNewerGuides(saved)).toEqual({ zion: saved.zion });
  });

  it('keeps the saved copy when the API is down or wrong', async () => {
    answer({ error: 'no' }, 503);
    expect(await fetchNewerGuides(saved)).toBeNull();
    answer({ hello: 'world' });
    expect(await fetchNewerGuides(saved)).toBeNull();
  });
});
