import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { formatLocation } from '../lib/excursions';
import type { Country, Excursion } from '../lib/profile';
import { STYLE_URL } from './mapStyle';

type Point = NonNullable<Excursion['location']>;

interface Props {
  value: Point | undefined;
  /** What to show when there's no pin yet. */
  view: Country['mapViews'][number];
  onPick: (point: Point) => void;
}

/** A small map to put one pin on, by tapping or dragging it. The coordinates can also be typed next to it, so it isn't the only way. */
export function LocationPicker({ value, view, onPick }: Readonly<Props>) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap>(null);
  const pin = useRef<Marker>(null);
  const start = useRef({ value, view });
  /** The point picked on the map itself, where the person is already looking. */
  const picked = useRef<string>(undefined);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = (at) => {
      picked.current = formatLocation(at);
      onPick(at);
    };
  });

  useEffect(() => {
    const { value, view } = start.current;
    const m = new MapLibreMap({
      container: container.current!,
      style: STYLE_URL,
      ...(value ? { center: value, zoom: 10 } : { bounds: view.bounds }),
      attributionControl: { compact: true },
    });
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const marker = new Marker({ color: '#c4552d', draggable: true });
    m.on('click', (e) => pick.current(e.lngLat.wrap()));
    marker.on('dragend', () => pick.current(marker.getLngLat().wrap()));
    map.current = m;
    pin.current = marker;
    return () => m.remove();
  }, []);

  const [lat, lng] = [value?.lat, value?.lng];
  useEffect(() => {
    const [m, marker] = [map.current!, pin.current!];
    if (lat === undefined || lng === undefined || Math.abs(lat) > 90) {
      marker.remove();
      return;
    }
    marker.setLngLat([lng, lat]).addTo(m);
    // Pasted or typed in, so go there.
    if (picked.current !== formatLocation({ lat, lng })) m.jumpTo({ center: [lng, lat], zoom: Math.max(m.getZoom(), 9) });
  }, [lat, lng]);

  return <div ref={container} className="location-picker" role="application" aria-label="Map to put the pin on" />;
}
