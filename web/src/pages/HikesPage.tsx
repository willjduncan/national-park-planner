import { Link } from 'react-router-dom';
import { getPlace, hikes } from '../data/content';

export function HikesPage() {
  return (
    <div className="page">
      <h1>Hikes</h1>
      {hikes.length === 0 ? (
        <div className="empty-state">
          <p>
            Every hike will live here, sortable by effort, miles, elevation gain, permits and season.
          </p>
          <p className="muted">No hikes have been logged yet. Add files to content/hikes to fill this page.</p>
        </div>
      ) : (
        <ul className="hike-list">
          {hikes.map((h) => (
            <li key={h.slug}>
              <strong>{h.name}</strong> ·{' '}
              <Link to={`/places/${h.place}`}>{getPlace(h.place)?.name ?? h.place}</Link> · {h.miles} mi
              {h.effortBand && <span className={`effort effort--${h.effortBand.replace(' ', '-').toLowerCase()}`}>{h.effortBand}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
