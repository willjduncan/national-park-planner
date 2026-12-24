import { useLocation, useNavigate } from 'react-router-dom';
import { countries } from '../data/content';
import { countryPath } from '../lib/countryUrl';
import { useCountry } from '../lib/useCountry';

export function CountrySwitch() {
  const country = useCountry();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // Filters and the open park belong to the old country, so go to the top of the same section.
  const section = pathname.startsWith('/hikes') ? '/hikes' : '/';

  return (
    <select
      className="country-switch"
      aria-label="Country"
      value={country.code}
      onChange={(e) => navigate(countryPath(section, e.target.value))}
    >
      {countries.map((c) => (
        <option key={c.code} value={c.code}>{c.name}</option>
      ))}
    </select>
  );
}
