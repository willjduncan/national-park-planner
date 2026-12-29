import { useLocation } from 'react-router-dom';
import { countries, countryOfPlace, getCountry } from '../data/content';
import { countryCodeFromParams } from './countryUrl';
import type { Country } from './profile';

const known = countries.map((c) => c.code);

/** The country being browsed: that of the park, hike or other excursion on screen or being logged, else the one in the URL. */
export function useCountry(): Country {
  const { pathname, search } = useLocation();
  // Excursion slugs are "<place>--<name>".
  const params = new URLSearchParams(search);
  const page = /^\/(?:places|hikes|excursions)\/([^/]+)/.exec(pathname)?.[1] ?? params.get('excursion') ?? params.get('place');
  return getCountry((page && countryOfPlace(page.split('--')[0])) || countryCodeFromParams(params, known));
}
