import { useLocation } from 'react-router-dom';
import { countries, countryOfPlace, getCountry } from '../data/content';
import { placeOf } from './countries';
import { countryCodeFromParams } from './countryUrl';
import type { Country } from './profile';

const known = countries.map((c) => c.code);

/** The country being browsed: that of the park, area, hike or other excursion on screen or being logged, else the one in the URL. */
export function useCountry(): Country {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const page = /^\/(?:places|areas|hikes|excursions)\/([^/]+)/.exec(pathname)?.[1] ?? params.get('excursion') ?? params.get('place');
  return getCountry((page && countryOfPlace(placeOf(page))) || countryCodeFromParams(params, known));
}
