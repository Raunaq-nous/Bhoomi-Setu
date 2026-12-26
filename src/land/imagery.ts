/** Dated satellite pictures from Esri's public World Imagery Wayback archive, which starts in 2014. */
export const WAYBACK_CONFIG_URL = "https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json";
export const IMAGERY_CREDIT = "Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community";

export type ImageryRelease = { id: string; date: string; tiles: string };

/**
 * Much of the countryside has no close-up picture, above all in older releases. Esri answers with a 404 that lacks
 * the CORS header, so the browser reports a network failure and the map would stay blank. Loading tiles through
 * this protocol turns the failure into a plain 404, and the map then shows the nearest wider picture.
 */
export const IMAGERY_PROTOCOL = "land-imagery";
export const CURRENT_IMAGERY_TILES = `${IMAGERY_PROTOCOL}://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false`;
/** Esri covers the whole world at this zoom in every release, so a failure here means the pictures cannot be reached. */
const WORLD_ZOOM = 8;

export async function loadImageryTile(url: string, signal: AbortSignal, load: typeof fetch = fetch): Promise<ArrayBuffer> {
  const response = await load(url.replace(`${IMAGERY_PROTOCOL}://`, "https://"), { signal }).catch((error: unknown) => {
    if (signal.aborted) throw error;
    return undefined;
  });
  if (response?.ok) return response.arrayBuffer();
  const zoom = Number(/\/(\d+)\/\d+\/\d+(?:\?.*)?$/.exec(url)?.[1] ?? 0);
  throw Object.assign(new Error("No picture for this tile"), { status: zoom > WORLD_ZOOM ? 404 : 0 });
}

const TILE_PREFIX = "https://wayback.maptiles.arcgis.com/";

/** Oldest first. The date is when Esri published the picture, which can be months or years after it was taken. */
export function readWaybackReleases(config: unknown): ImageryRelease[] {
  if (!config || typeof config !== "object") return [];
  return Object.entries(config as Record<string, { itemTitle?: unknown; itemURL?: unknown }>)
    .flatMap(([id, entry]) => {
      const date = typeof entry?.itemTitle === "string" ? /(\d{4}-\d{2}-\d{2})/.exec(entry.itemTitle)?.[1] : undefined;
      if (!date || typeof entry.itemURL !== "string" || !entry.itemURL.startsWith(TILE_PREFIX)) return [];
      return [{ id, date, tiles: entry.itemURL.replace("{level}", "{z}").replace("{row}", "{y}").replace("{col}", "{x}").replace("https://", `${IMAGERY_PROTOCOL}://`) }];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
