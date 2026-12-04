/** WMO weather interpretation codes, as returned by Open-Meteo. */
const codes: [codes: number[], label: string, icon: string][] = [
  [[0], 'Clear', '☀️'],
  [[1], 'Mostly clear', '🌤️'],
  [[2], 'Partly cloudy', '⛅'],
  [[3], 'Overcast', '☁️'],
  [[45, 48], 'Fog', '🌫️'],
  [[51, 53, 55], 'Drizzle', '🌦️'],
  [[56, 57], 'Freezing drizzle', '🌧️'],
  [[61, 63, 65], 'Rain', '🌧️'],
  [[66, 67], 'Freezing rain', '🌧️'],
  [[71, 73, 75, 77], 'Snow', '🌨️'],
  [[80, 81, 82], 'Showers', '🌦️'],
  [[85, 86], 'Snow showers', '🌨️'],
  [[95], 'Thunderstorms', '⛈️'],
  [[96, 99], 'Thunderstorms with hail', '⛈️'],
];

export function describeWeather(code: number): { label: string; icon: string } {
  const match = codes.find(([c]) => c.includes(code));
  return match ? { label: match[1], icon: match[2] } : { label: 'Unknown', icon: '·' };
}
