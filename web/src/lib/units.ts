import type { Country } from './profile';

/** Everything is stored in miles, feet, acres, °F and mph, and converted here for display. */
export type Units = Country['units'];

/** "1,804" -> 1804. NaN when it isn't a number. */
export const readNumber = (typed: string) => Number(typed.trim().replaceAll(',', ''));

const number = new Intl.NumberFormat('en-US');
const round = (n: number, digits = 0) => Number(n.toFixed(digits));

/** Longer distances, such as a hike's length. */
export const distance = {
  unit: (u: Units) => (u === 'metric' ? 'km' : 'mi'),
  value: (miles: number, u: Units) => (u === 'metric' ? round(miles * 1.609344, 1) : miles),
  toMiles: (n: number, u: Units) => (u === 'metric' ? round(n / 1.609344, 2) : n),
  format: (miles: number, u: Units) => `${distance.value(miles, u)} ${distance.unit(u)}`,
};

export const elevation = {
  unit: (u: Units) => (u === 'metric' ? 'm' : 'ft'),
  value: (feet: number, u: Units) => number.format(u === 'metric' ? round(feet * 0.3048) : feet),
  toFeet: (n: number, u: Units) => (u === 'metric' ? round(n / 0.3048) : n),
  format: (feet: number, u: Units) => `${elevation.value(feet, u)} ${elevation.unit(u)}`,
};

/** A label and value for a park's size. */
export function area(acres: number, u: Units): [label: string, value: string] {
  return u === 'metric' ? ['Area', `${number.format(round(acres * 0.0040468564))} km²`] : ['Acres', number.format(acres)];
}

/** In degrees, without the letter. */
export const temperature = (f: number, u: Units) => Math.round(u === 'metric' ? ((f - 32) * 5) / 9 : f);

export const wind = (mph: number, u: Units) => (u === 'metric' ? `${Math.round(mph * 1.609344)} km/h` : `${Math.round(mph)} mph`);
