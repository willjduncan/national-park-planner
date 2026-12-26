import { useLocation } from 'react-router-dom';
import { countries, countryOfPlace, getCountry } from '../data/content';
import { countryCodeFromParams } from './countryUrl';
import type { Country } from './profile';

const known = countries.map((c) => c.code);

/** The country being browsed: that of the park or hike on screen, else the one in the URL. */
export function useCountry(): Country {
  const { pathname, search } = useLocation();
  // Hike slugs are "<place>--<trail>".
  const slug = /^\/(?:places|hikes)\/([^/]+)/.exec(pathname)?.[1].split('--')[0];
  return getCountry((slug && countryOfPlace(slug)) || countryCodeFromParams(new URLSearchParams(search), known));
}
