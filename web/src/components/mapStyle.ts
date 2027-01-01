import { setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre computes its worker path at runtime, which Vite can't follow: dev pre-bundling
// breaks the path and the build drops the file. `?worker&url` has Vite serve and bundle it
// as a real worker (a plain `?url` import gets the dev client injected, which kills the worker).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(workerUrl);

/** The background for every map. Importing this also sets MapLibre up, so only do that in code that's loaded separately. */
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
