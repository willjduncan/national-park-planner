import type { FeatureCollection, Point } from 'geojson';
import { Map as MapLibreMap, NavigationControl, Popup, type ExpressionSpecification, type GeoJSONSource, type MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { Country } from '../lib/profile';
import { STYLE_URL } from './mapStyle';

/** A park, or one or more trips outside the parks. */
export interface Pin {
  /** The page it opens, which also tells it apart. */
  path: string;
  name: string;
  /** Without one, it's only on the list. */
  location?: { lat: number; lng: number };
  visited: boolean;
  isPark: boolean;
}

function toGeoJson(pins: Pin[]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: pins.flatMap(({ location, ...properties }) =>
      location ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [location.lng, location.lat] }, properties }] : [],
    ),
  };
}

/** The one being pointed at, on the map or the list. */
const hover: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];

interface Props {
  /** Shortcut buttons. The map opens on the first, and moves there when they change. */
  views: Country['mapViews'];
  pins: Pin[];
  hovered: string | null;
  onHover: (path: string | null) => void;
  onSelect: (path: string) => void;
}

export function ParkMap({ views, pins, hovered, onHover, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [loaded, setLoaded] = useState(false);
  const lastHovered = useRef<string | null>(null);

  const initialBounds = useRef(views[0].bounds);

  // Keep the latest callbacks without recreating the map.
  const handlers = useRef({ onHover, onSelect });
  useEffect(() => {
    handlers.current = { onHover, onSelect };
  });

  useEffect(() => {
    const m = new MapLibreMap({
      container: container.current!,
      style: STYLE_URL,
      bounds: initialBounds.current,
      fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: true },
    });
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    map.current = m;

    const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 10 });

    m.on('load', () => {
      // The Positron style only shows state lines when zoomed in; draw them at every zoom,
      // under the labels (the first label layer is waterway_line_label).
      m.addLayer(
        {
          id: 'state-lines',
          type: 'line',
          source: 'openmaptiles',
          'source-layer': 'boundary',
          filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
          paint: {
            'line-color': '#a39c8e',
            'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.6, 8, 1.4],
          },
        },
        m.getLayer('waterway_line_label') ? 'waterway_line_label' : undefined,
      );

      m.addSource('places', { type: 'geojson', data: toGeoJson([]), promoteId: 'path' });
      m.addLayer({
        id: 'places',
        type: 'circle',
        source: 'places',
        paint: {
          // Parks are dots, and what's outside them are smaller rings, so they differ by more than color.
          'circle-radius': ['case', hover, 10, ['get', 'isPark'], 7, 5],
          'circle-color': ['case', ['!', ['get', 'isPark']], '#ffffff', ['get', 'visited'], '#2f5d46', '#b9b2a3'],
          'circle-stroke-color': ['case', ['all', ['!', ['get', 'isPark']], ['!', ['get', 'visited']]], '#b9b2a3', ['any', hover, ['!', ['get', 'isPark']]], '#c4552d', '#ffffff'],
          'circle-stroke-width': ['case', ['any', hover, ['!', ['get', 'isPark']]], 3, 2],
        },
      });
      setLoaded(true);
    });

    m.on('mousemove', 'places', (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      if (!feature) return;
      m.getCanvas().style.cursor = 'pointer';
      handlers.current.onHover(feature.properties.path as string);
      popup
        .setLngLat((feature.geometry as Point).coordinates as [number, number])
        .setText(feature.properties.name as string)
        .addTo(m);
    });
    m.on('mouseleave', 'places', () => {
      m.getCanvas().style.cursor = '';
      handlers.current.onHover(null);
      popup.remove();
    });
    m.on('click', 'places', (e: MapLayerMouseEvent) => {
      const path = e.features?.[0]?.properties.path as string | undefined;
      if (path) handlers.current.onSelect(path);
    });

    return () => {
      popup.remove();
      m.remove();
      map.current = null;
    };
  }, []);

  const shownViews = useRef(views);
  useEffect(() => {
    if (shownViews.current === views) return;
    shownViews.current = views;
    // Countries are far apart, so jump instead of flying across the ocean.
    map.current?.fitBounds(views[0].bounds, { padding: 24, animate: false });
  }, [views]);

  useEffect(() => {
    if (!loaded) return;
    void (map.current!.getSource('places') as GeoJSONSource).setData(toGeoJson(pins));
  }, [loaded, pins]);

  useEffect(() => {
    const m = map.current;
    if (!loaded || !m) return;
    if (lastHovered.current) m.setFeatureState({ source: 'places', id: lastHovered.current }, { hover: false });
    if (hovered) m.setFeatureState({ source: 'places', id: hovered }, { hover: true });
    lastHovered.current = hovered;
  }, [loaded, hovered, pins]);

  return (
    <div className="park-map">
      <div ref={container} className="park-map__canvas" />
      <div className="park-map__regions" role="group" aria-label="Jump to region">
        {views.map((r) => (
          <button key={r.label} type="button" onClick={() => map.current?.fitBounds(r.bounds, { padding: 24 })}>
            {r.label}
          </button>
        ))}
      </div>
      <div className="park-map__legend" aria-hidden="true">
        {pins.some((p) => p.isPark) && <span><i className="dot dot--visited" /> Visited</span>}
        {pins.some((p) => !p.visited) && <span><i className="dot" /> Not yet</span>}
        {pins.some((p) => !p.isPark) && <span><i className="dot dot--beyond" /> Beyond the parks</span>}
      </div>
    </div>
  );
}
