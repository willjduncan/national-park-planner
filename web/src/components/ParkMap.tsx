import type { FeatureCollection, Point } from 'geojson';
import {
  Map as MapLibreMap,
  NavigationControl,
  Popup,
  type GeoJSONSource,
  setWorkerUrl,
  type MapLayerMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre computes its worker path at runtime, which Vite can't follow: dev pre-bundling
// breaks the path and the build drops the file. `?worker&url` has Vite serve and bundle it
// as a real worker (a plain `?url` import gets the dev client injected, which kills the worker).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState } from 'react';
import type { Place } from '../data/content';
import type { Country } from '../lib/profile';

setWorkerUrl(workerUrl);

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

function toGeoJson(places: Place[]): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: places
      .filter((p) => p.details)
      .map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.details!.location.lng, p.details!.location.lat] },
        properties: { slug: p.slug, name: p.name, visited: p.visited, rank: p.rank ?? null },
      })),
  };
}

interface Props {
  /** Shortcut buttons. The map opens on the first, and moves there when they change. */
  views: Country['mapViews'];
  places: Place[];
  hovered: string | null;
  onHover: (slug: string | null) => void;
  onSelect: (slug: string) => void;
}

export function ParkMap({ views, places, hovered, onHover, onSelect }: Props) {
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

      m.addSource('places', { type: 'geojson', data: toGeoJson([]), promoteId: 'slug' });
      m.addLayer({
        id: 'places',
        type: 'circle',
        source: 'places',
        paint: {
          'circle-radius': ['case', ['boolean', ['feature-state', 'hover'], false], 10, 7],
          'circle-color': ['case', ['get', 'visited'], '#2f5d46', '#b9b2a3'],
          'circle-stroke-color': ['case', ['boolean', ['feature-state', 'hover'], false], '#c4552d', '#ffffff'],
          'circle-stroke-width': ['case', ['boolean', ['feature-state', 'hover'], false], 3, 2],
        },
      });
      setLoaded(true);
    });

    m.on('mousemove', 'places', (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      if (!feature) return;
      m.getCanvas().style.cursor = 'pointer';
      handlers.current.onHover(feature.properties.slug as string);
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
      const slug = e.features?.[0]?.properties.slug as string | undefined;
      if (slug) handlers.current.onSelect(slug);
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
    void (map.current!.getSource('places') as GeoJSONSource).setData(toGeoJson(places));
  }, [loaded, places]);

  useEffect(() => {
    const m = map.current;
    if (!loaded || !m) return;
    if (lastHovered.current) m.setFeatureState({ source: 'places', id: lastHovered.current }, { hover: false });
    if (hovered) m.setFeatureState({ source: 'places', id: hovered }, { hover: true });
    lastHovered.current = hovered;
  }, [loaded, hovered, places]);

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
        <span><i className="dot dot--visited" /> Visited</span>
        <span><i className="dot" /> Not yet</span>
      </div>
    </div>
  );
}
