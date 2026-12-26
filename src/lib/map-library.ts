/** Loads MapLibre with the worker copied to public/ by next.config.ts. Without it, no boundary is drawn. */
export async function loadMapLibrary() {
  const library = await import("maplibre-gl");
  library.setWorkerUrl(new URL("/maplibre/maplibre-gl-worker.mjs", window.location.origin).href);
  return library;
}
