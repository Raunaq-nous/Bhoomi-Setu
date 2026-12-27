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
const tileZoom = (url: string) => Number(/\/(\d+)\/\d+\/\d+(?:\?.*)?$/.exec(url)?.[1] ?? 0);

export async function loadImageryTile(url: string, signal: AbortSignal, load: typeof fetch = fetch): Promise<ArrayBuffer> {
  const response = await load(url.replace(`${IMAGERY_PROTOCOL}://`, "https://"), { signal }).catch((error: unknown) => {
    if (signal.aborted) throw error;
    return undefined;
  });
  if (response?.ok) return response.arrayBuffer();
  const zoom = tileZoom(url);
  throw Object.assign(new Error("No picture for this tile"), { status: zoom > WORLD_ZOOM ? 404 : 0 });
}

/** From this zoom on, single houses and field edges can be seen, so the picture is worth sharpening. */
const CLOSE_ZOOM = 15;

/** Lifts edges that the satellite picture has softened. It adds no detail that is not in the picture. */
export function sharpen(pixels: Uint8ClampedArray, width: number, height: number, amount = 1.1): Uint8ClampedArray {
  const result = new Uint8ClampedArray(pixels);
  const row = width * 4;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const [left, right, above, below] = [x ? -4 : 0, x < width - 1 ? 4 : 0, y ? -row : 0, y < height - 1 ? row : 0];
    const at = y * row + x * 4;
    for (let index = at; index < at + 3; index += 1) {
      const soft = (4 * pixels[index] + 2 * (pixels[index + left] + pixels[index + right] + pixels[index + above] + pixels[index + below]) + pixels[index + left + above] + pixels[index + right + above] + pixels[index + left + below] + pixels[index + right + below]) / 16;
      result[index] = pixels[index] + amount * (pixels[index] - soft);
    }
  }
  return result;
}

/** One satellite tile ready to draw, sharpened when it is close enough to matter. */
export async function loadPicture(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const picture = await createImageBitmap(new Blob([await loadImageryTile(url, signal)]));
  if (tileZoom(url) < CLOSE_ZOOM) return picture;
  const canvas = document.createElement("canvas");
  canvas.width = picture.width;
  canvas.height = picture.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return picture;
  context.drawImage(picture, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  image.data.set(sharpen(image.data, canvas.width, canvas.height));
  picture.close();
  return createImageBitmap(image);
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
