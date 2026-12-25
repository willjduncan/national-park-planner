import { describe, expect, it } from 'vitest';
import { countryCodeFromParams, countryPath, withCountry } from './countryUrl';

const known = ['US', 'NZ'];

describe('country in the URL', () => {
  it('reads known countries and falls back to the default', () => {
    expect(countryCodeFromParams(new URLSearchParams('country=nz'), known)).toBe('NZ');
    expect(countryCodeFromParams(new URLSearchParams('country=zz'), known)).toBe('US');
    expect(countryCodeFromParams(new URLSearchParams(), known)).toBe('US');
  });

  it('writes it only when it is not the default', () => {
    expect(withCountry(new URLSearchParams('q=a'), 'NZ').toString()).toBe('q=a&country=nz');
    expect(withCountry(new URLSearchParams('q=a&country=nz'), 'US').toString()).toBe('q=a');
    expect([countryPath('/hikes', 'NZ'), countryPath('/hikes', 'US')]).toEqual(['/hikes?country=nz', '/hikes']);
  });
});
