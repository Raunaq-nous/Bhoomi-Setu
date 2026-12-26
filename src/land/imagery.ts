/** Dated satellite pictures from Esri's public World Imagery Wayback archive, which starts in 2014. */
export const WAYBACK_CONFIG_URL = "https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json";
export const CURRENT_IMAGERY_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const IMAGERY_CREDIT = "Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community";

export type ImageryRelease = { id: string; date: string; tiles: string };

const TILE_PREFIX = "https://wayback.maptiles.arcgis.com/";

/** Oldest first. The date is when Esri published the picture, which can be months or years after it was taken. */
export function readWaybackReleases(config: unknown): ImageryRelease[] {
  if (!config || typeof config !== "object") return [];
  return Object.entries(config as Record<string, { itemTitle?: unknown; itemURL?: unknown }>)
    .flatMap(([id, entry]) => {
      const date = typeof entry?.itemTitle === "string" ? /(\d{4}-\d{2}-\d{2})/.exec(entry.itemTitle)?.[1] : undefined;
      if (!date || typeof entry.itemURL !== "string" || !entry.itemURL.startsWith(TILE_PREFIX)) return [];
      return [{ id, date, tiles: entry.itemURL.replace("{level}", "{z}").replace("{row}", "{y}").replace("{col}", "{x}") }];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
