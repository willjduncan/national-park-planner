import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { OwnerOnly } from '../components/OwnerOnly';
import { RankingEditor } from '../components/RankingEditor';
import { useAccount } from '../data/useAccount';
import { useData } from '../data/useData';
import { countryPath } from '../lib/countryUrl';
import { rankingOf } from '../lib/ranking';
import { useCountry } from '../lib/useCountry';

/** Puts the parks I've been to in order, one country at a time: `?country=nz`. */
export function RankingPage() {
  const country = useCountry();
  const { saveRanking } = useAccount();
  const { getPlace, profile } = useData();
  /** Set once it's saved and the editor is gone, so it doesn't ask about unsaved changes. */
  const [saved, setSaved] = useState(false);
  const parks = countryPath('/', country.code);
  if (saved) return <Navigate to={parks} replace />;

  return (
    <OwnerOnly title="Rank the parks">
      <p>
        My favorites in {country.nameInText ?? country.name}, best first. Drag a park by its dots, or use the arrows. Use = to tie it with the one above.
      </p>
      <RankingEditor
        key={country.code}
        ranking={rankingOf(profile.visits.filter((v) => getPlace(v.place)?.country === country.code))}
        nameOf={(place) => getPlace(place)?.name ?? place}
        onSave={(before, after) => saveRanking(country.code, before, after)}
        onSaved={() => setSaved(true)}
        backTo={parks}
      />
    </OwnerOnly>
  );
}
