import { centreOf, SQUARE_METRES_PER_DISMIL } from "@/land/measure";
import type { Highlight, HighlightItem, LandPack, LandParcel, ParcelStatus, Position, SurveyKind, SurveySheet } from "@/land/pack";

export type MapKind = "satellite" | SurveyKind;
/** One line of a paper, with the plot it belongs to. */
export type Line = HighlightItem & { key: string; status: ParcelStatus; parcel: LandParcel; group: Highlight };

export function linesOf(pack: LandPack, choice: string): Line[] {
  const parcels = new Map(pack.parcels.map((parcel) => [parcel.id, parcel]));
  return pack.highlights.filter((group) => choice === "all" || group.id === choice)
    .flatMap((group) => group.items.map((item, index) => { const parcel = parcels.get(item.parcelId)!; return { ...item, key: `${group.id}/${index}`, status: parcel.status, parcel, group }; }));
}

/** The outline drawn on a survey. The same ground is shown from the other survey when this one has no outline. */
export const ringsOn = (line: HighlightItem, map: MapKind): Position[][] => (map === "cadastral" ? (line.old.length ? line.old : line.now) : line.now.length ? line.now : line.old);

export function highlightFeatures(lines: Line[], map: MapKind, words: { oldNumber: string; newNumber: string }, selectedId?: string): GeoJSON.FeatureCollection {
  const seen = new Map<string, GeoJSON.Feature>();
  const side = map === "cadastral" ? "old" : "now";
  // A plot that has its own outline on this survey does not also need the one borrowed from the other survey.
  const drawn = new Set(lines.filter((line) => line[side].length).map((line) => line.parcelId));
  for (const line of lines) {
    const properties = { parcelId: line.parcelId, status: line.status, chosen: line.parcelId === selectedId };
    const own = line[side].length > 0;
    if (!own && drawn.has(line.parcelId)) continue;
    const rings = ringsOn(line, map);
    // The number that belongs to the outline on show, so a new number is never read as an old one.
    const newNumber = map !== "cadastral" ? line.nowPlots.length > 0 && (own || !rings.length) : !own && line.now.length > 0;
    const numbers = newNumber ? line.nowPlots : line.oldPlots.length ? line.oldPlots : line.nowPlots;
    const prefix = own || !rings.length ? "" : newNumber ? words.newNumber : words.oldNumber;
    rings.forEach((ring, index) => {
      const key = JSON.stringify(ring);
      if (seen.has(key)) return;
      seen.set(key, { type: "Feature", properties: { ...properties, own }, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } });
      seen.set(`${key}/label`, { type: "Feature", properties: { ...properties, label: `${prefix} ${rings.length === numbers.length ? numbers[index] : index ? "" : numbers.join(", ")}`.trim() }, geometry: { type: "Point", coordinates: centreOf(ring) } });
    });
    if (!rings.length && line.parcel.pin) seen.set(`${line.parcelId}/pin`, { type: "Feature", properties: { ...properties, label: numbers.join(", ") || line.parcel.plot, spot: true }, geometry: { type: "Point", coordinates: line.parcel.pin.position } });
  }
  return { type: "FeatureCollection", features: [...seen.values()] };
}

/** Lines with nothing to show are counted too, so that no plot drops out of sight. */
export const account = (lines: Line[]) => ({
  total: lines.length,
  dismil: lines.reduce((sum, line) => sum + (line.dismil ?? 0), 0),
  old: lines.filter((line) => line.old.length).length,
  now: lines.filter((line) => line.now.length).length,
  missing: lines.filter((line) => !line.old.length && !line.now.length),
});

export function sheetFeatures(sheets: SurveySheet[]): { lines: GeoJSON.FeatureCollection; labels: GeoJSON.FeatureCollection } {
  const place = (sheet: SurveySheet, x: number, y: number): Position => [sheet.origin[0] + x / 1e6, sheet.origin[1] + y / 1e6];
  return {
    lines: { type: "FeatureCollection", features: sheets.map((sheet) => ({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: sheet.lines.map((line) => {
      let [x, y] = line;
      const points = [place(sheet, x, y)];
      for (let index = 2; index + 1 < line.length; index += 2) { x += line[index]; y += line[index + 1]; points.push(place(sheet, x, y)); }
      return points;
    }) } })) },
    labels: { type: "FeatureCollection", features: sheets.flatMap((sheet) => sheet.labels.map(([x, y, label]): GeoJSON.Feature => ({ type: "Feature", properties: { label }, geometry: { type: "Point", coordinates: place(sheet, x, y) } }))) },
  };
}

/** Metres east and north of the outline's own centre. */
export function inMetres(ring: Position[], centre = centreOf(ring)): [number, number][] {
  const east = 111_320 * Math.cos((centre[1] * Math.PI) / 180);
  return ring.map(([x, y]) => [(x - centre[0]) * east, (y - centre[1]) * 110_574]);
}
export const sideOf = (dismil: number) => Math.sqrt(dismil * SQUARE_METRES_PER_DISMIL);
