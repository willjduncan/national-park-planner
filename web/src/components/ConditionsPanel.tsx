import { useConditions, type ParkAlert } from '../lib/conditions';
import { temperature, wind, type Units } from '../lib/units';
import { describeWeather } from '../lib/weather';

/** How to name each alert source in a sentence. */
const sources: Record<string, { name: string; alerts: string }> = {
  NPS: { name: 'the NPS', alerts: 'NPS alerts' },
  DOC: { name: 'DOC', alerts: 'DOC track alerts' },
};

const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** Open-Meteo dates are calendar dates (yyyy-mm-dd); parse them as local midnight, not UTC. */
function localDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function AlertItem({ alert, sourceName }: { alert: ParkAlert; sourceName: string }) {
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
            More from {sourceName} ↗
          </a>
        )}
      </details>
    </li>
  );
}

interface Props {
  place: string;
  source: string;
  officialUrl?: string;
  units: Units;
}

export function ConditionsPanel({ place, source, officialUrl, units }: Readonly<Props>) {
  const state = useConditions(place);
  const from = sources[source] ?? { name: source, alerts: `${source} alerts` };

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
                <strong>{temperature(day.highF, units)}°</strong> {temperature(day.lowF, units)}°
              </span>
              {day.precipitationChance !== null && (
                <span className="forecast__precip" title="Chance of precipitation">
                  💧 {day.precipitationChance}%
                </span>
              )}
              {day.windMaxMph !== null && (
                <span className="forecast__wind" title="Max wind">
                  {wind(day.windMaxMph, units)}
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <h3 className="conditions__subhead">
        Alerts and closures {alerts && <span className="count">{alerts.length}</span>}
      </h3>
      {alerts === null ? (
        <p className="muted">
          Alerts couldn't be loaded.{' '}
          {officialUrl && <a href={officialUrl} target="_blank" rel="noreferrer">Check the official site ↗</a>}
        </p>
      ) : alerts.length === 0 ? (
        <p className="muted">No active {from.alerts}.</p>
      ) : (
        <ul className="alerts">
          {alerts.map((a) => (
            <AlertItem key={a.title} alert={a} sourceName={from.name} />
          ))}
        </ul>
      )}
      <p className="conditions__source">
        Alerts from {from.name}, forecast from Open-Meteo. Updated {timeFormat.format(new Date(fetchedAt))}.
      </p>
    </div>
  );
}
