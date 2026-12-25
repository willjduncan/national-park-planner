/** The country being browsed is kept in the URL as `?country=nz`, so links and the back button work. */
export const DEFAULT_COUNTRY = 'US';

export function countryCodeFromParams(params: URLSearchParams, known: string[]): string {
  const code = params.get('country')?.toUpperCase();
  return code && known.includes(code) ? code : DEFAULT_COUNTRY;
}

/** Adds the country to a page's other parameters. The default country is left out. */
export function withCountry(params: URLSearchParams, code: string): URLSearchParams {
  const next = new URLSearchParams(params);
  if (code === DEFAULT_COUNTRY) next.delete('country');
  else next.set('country', code.toLowerCase());
  return next;
}

export function countryPath(path: string, code: string): string {
  const query = withCountry(new URLSearchParams(), code).toString();
  return query ? `${path}?${query}` : path;
}
