/** The subset of the NPS /parks response we keep in content/nps/parks.json. */
export interface NpsPark {
  parkCode: string;
  fullName: string;
  description: string;
  latitude: number;
  longitude: number;
  url: string;
  directionsUrl: string;
  weatherInfo: string;
  states: string;
  entranceFees: { title: string; cost: string; description: string }[];
  images: { url: string; altText: string; title: string; credit: string }[];
}
