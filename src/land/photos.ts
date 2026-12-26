import type { LandDocument } from "@/land/documents";
import type { LandPack, Position } from "@/land/pack";

const EXIF = [0x45, 0x78, 0x69, 0x66, 0, 0];

/** Reads where and when a photo was taken from the details cameras write into JPEG and HEIC files. */
export function readPhotoDetails(buffer: ArrayBuffer): { position?: Position; takenOn?: string } {
  const bytes = new Uint8Array(buffer);
  for (let at = bytes.indexOf(EXIF[0]); at >= 0; at = bytes.indexOf(EXIF[0], at + 1)) {
    if (!EXIF.every((value, index) => bytes[at + index] === value)) continue;
    try { return readTiff(new DataView(buffer, at + EXIF.length)); } catch { /* Damaged details are the same as none. */ }
  }
  return {};
}

function readTiff(view: DataView) {
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) throw new Error("not a photo header");
  const little = order === 0x4949;
  const long = (at: number) => view.getUint32(at, little);
  if (view.getUint16(2, little) !== 42) throw new Error("not a photo header");
  const tags = (start: number) => new Map(Array.from({ length: view.getUint16(start, little) }, (_, index) => { const at = start + 2 + index * 12; return [view.getUint16(at, little), { count: long(at + 4), value: at + 8 }] as const; }));
  const words = (tag?: { count: number; value: number }) => {
    if (!tag) return "";
    const from = tag.count > 4 ? long(tag.value) : tag.value;
    return Array.from({ length: tag.count }, (_, index) => String.fromCharCode(view.getUint8(from + index))).join("").replace(/\0.*$/, "");
  };
  const degrees = (tag?: { count: number; value: number }) => {
    if (!tag || tag.count < 3) return NaN;
    const from = long(tag.value);
    return [0, 1, 2].reduce((sum, index) => { const bottom = long(from + index * 8 + 4); return sum + (bottom ? long(from + index * 8) / bottom : 0) / 60 ** index; }, 0);
  };
  const first = tags(long(4));
  const details = first.has(0x8769) ? tags(long(first.get(0x8769)!.value)) : undefined;
  const gps = first.has(0x8825) ? tags(long(first.get(0x8825)!.value)) : undefined;
  const day = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(words(details?.get(0x9003)));
  const takenOn = day && day[1] !== "0000" ? `${day[1]}-${day[2]}-${day[3]} ${day[4]}:${day[5]}` : undefined;
  const latitude = degrees(gps?.get(2)) * (words(gps?.get(1)) === "S" ? -1 : 1);
  const longitude = degrees(gps?.get(4)) * (words(gps?.get(3)) === "W" ? -1 : 1);
  // Phones without a fix write zeros.
  const known = Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude !== 0 || longitude !== 0);
  return { ...(known ? { position: [longitude, latitude] as Position } : {}), ...(takenOn ? { takenOn } : {}) };
}

export const isInside = ([x, y]: Position, ring: Position[]) =>
  ring.reduce((inside, [x1, y1], index) => { const [x2, y2] = ring[(index + 1) % ring.length]; return y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !inside : inside; }, false);

/** The plot whose outline holds this point. Lines the person drew count before the survey's. No outline means no guess. */
export function plotAt(pack: LandPack, position: Position): string | undefined {
  const drawn = [...pack.shapes].sort((a, b) => Number(Boolean(a.survey)) - Number(Boolean(b.survey))).filter((shape) => shape.parcelId && shape.survey?.map !== "cadastral");
  return drawn.find((shape) => isInside(position, shape.corners))?.parcelId
    ?? pack.highlights.flatMap((group) => group.items).find((item) => item.now.some((ring) => isInside(position, ring)))?.parcelId;
}

/** Newest first, by the day the photo was taken where that is known. */
export const photosOf = (documents: LandDocument[], parcelId?: string) =>
  documents.filter((item) => item.photo && (!parcelId || item.parcelIds.includes(parcelId))).sort((a, b) => (b.photo!.takenOn ?? b.addedOn).localeCompare(a.photo!.takenOn ?? a.addedOn));

const pad = (value: number) => String(value).padStart(2, "0");
export const localMinute = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
