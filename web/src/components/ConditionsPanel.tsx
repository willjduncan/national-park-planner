import { useConditions, type ParkAlert } from '../lib/conditions';
import { describeWeather } from '../lib/weather';

const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** Open-Meteo dates are calendar dates (yyyy-mm-dd); parse them as local midnight, not UTC. */
function localDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function AlertItem({ alert }: { alert: ParkAlert }) {
  const tone = alert.category.toLowerCase().includes('closure')
    ? 'closure'
    : alert.category.toLowerCase().includes('danger')
      ? 'danger'
      : 'info';
  return (
    <li className={`alert alert--${tone}`}>
      <details>
        <summary>
          <span className="alert__category">{alert.category}</span>
          <span className="alert__title">{alert.title}</span>
        </summary>
        <p>{alert.description}</p>
        {alert.url && (
          <a href={alert.url} target="_blank" rel="noreferrer">
            More from the NPS ↗
          </a>
        )}
      </details>
    </li>
  );
}

export function ConditionsPanel({ parkCode }: { parkCode: string }) {
  const state = useConditions(parkCode);

  if (state.status === 'loading') {
    return (
      <div className="conditions conditions--loading" aria-busy="true">
        <div className="forecast">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="forecast__day skeleton" />
          ))}
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="conditions conditions--error" role="status">
        <p>
          Live conditions aren't available right now. {state.message}
          {import.meta.env.DEV && ' In development, check that the API is running (npm run api).'}
        </p>
      </div>
    );
  }

  const { alerts, forecast, fetchedAt } = state.data;
  return (
    <div className="conditions">
      <ol className="forecast" aria-label="7-day forecast">
        {forecast.map((day, i) => {
          const date = localDate(day.date);
          const weather = describeWeather(day.weatherCode);
          return (
            <li key={day.date} className="forecast__day">
              <span className="forecast__name">{i === 0 ? 'Today' : dayFormat.format(date)}</span>
              <span className="forecast__date">{dateFormat.format(date)}</span>
              <span className="forecast__icon" role="img" aria-label={weather.label} title={weather.label}>
                {weather.icon}
              </span>
              <span className="forecast__temps">
                <strong>{Math.round(day.highF)}°</strong> {Math.round(day.lowF)}°
              </span>
              {day.precipitationChance !== null && (
                <span className="forecast__precip" title="Chance of precipitation">
                  💧 {day.precipitationChance}%
                </span>
              )}
              {day.windMaxMph !== null && (
                <span className="forecast__wind" title="Max wind">
                  {Math.round(day.windMaxMph)} mph
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <h3 className="conditions__subhead">
        Alerts and closures <span className="count">{alerts.length}</span>
      </h3>
      {alerts.length === 0 ? (
        <p className="muted">No active NPS alerts.</p>
      ) : (
        <ul className="alerts">
          {alerts.map((a) => (
            <AlertItem key={a.title} alert={a} />
          ))}
        </ul>
      )}
      <p className="conditions__source">
        Alerts from the NPS, forecast from Open-Meteo. Updated {timeFormat.format(new Date(fetchedAt))}.
      </p>
    </div>
  );
}
