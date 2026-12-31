import { Link } from 'react-router-dom';
import { typeName, type DoneExcursion } from '../data/content';
import { useData } from '../data/useData';
import { routeTypes } from '../lib/excursions';
import { excursionPath, isHike } from '../lib/profile';
import { distance, elevation } from '../lib/units';
import { useCountry } from '../lib/useCountry';
import { EffortBadge } from './EffortBadge';
import { PartialBadge } from './PartialBadge';

interface Props {
  excursions: DoneExcursion[];
  /** Leave the park out on its own page. */
  showPlace?: boolean;
}

/** Hikes, tours and other things I've done, as photo cards. */
export function ExcursionCards({ excursions, showPlace = true }: Readonly<Props>) {
  return (
    <ul className="cards">
      {excursions.map((e) => (
        <li key={e.slug}><ExcursionCard excursion={e} showPlace={showPlace} /></li>
      ))}
    </ul>
  );
}

function ExcursionCard({ excursion: e, showPlace }: Readonly<{ excursion: DoneExcursion; showPlace: boolean }>) {
  const { units } = useCountry();
  const { coverFor, getPlace } = useData();
  const cover = coverFor(e);
  const facts = [
    !isHike(e) && typeName(e.type),
    e.miles !== undefined && distance.format(e.miles, units),
    e.route && routeTypes[e.route],
    e.gainFt !== undefined && `${elevation.format(e.gainFt, units)} gain`,
    e.completed.join(', '),
  ].filter(Boolean);

  return (
    <Link to={excursionPath(e)} className="excursion-card">
      <span className="excursion-card__photo">
        {cover && <img src={cover.src} srcSet={cover.srcSet} sizes="(max-width: 560px) 100vw, 300px" alt="" loading="lazy" />}
        {isHike(e) && <EffortBadge band={e.effortBand} score={e.effort} />}
      </span>
      <span className="excursion-card__body">
        <span className="excursion-card__name">{e.name}{e.partial && <PartialBadge />}</span>
        {showPlace && <span className="excursion-card__place">{getPlace(e.place)?.name}</span>}
        <span className="excursion-card__facts">{facts.join(' · ')}</span>
      </span>
    </Link>
  );
}
