/**
 * What a country's tips are kept under. An excursion outside the parks starts with it instead of a park's slug, as in
 * "us--monument-valley", and a photo from one has it as its place.
 */
export const countrySlug = (code: string) => code.toLowerCase();

/** Whether a place is a whole country, so outside its parks. No park's slug is this short. */
export const isCountrySlug = (place: string) => /^[a-z]{2}$/.test(place);

/** The park an excursion is in, or its country's slug. */
export const placeOf = (excursion: string) => excursion.split('--')[0];
