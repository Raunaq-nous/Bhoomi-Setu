import { parcelSpots } from "@/land/ask";
import { centreOf, SQUARE_METRES_PER_DISMIL } from "@/land/measure";
import type { Division, Highlight, HighlightItem, LandPack, LandParcel, ParcelStatus, Position, SurveyKind, SurveySheet } from "@/land/pack";

/** both: the first survey and the later one together. */
export type MapKind = "satellite" | "both" | SurveyKind;
/** One line of a paper, with the plot it belongs to. */
export type Line = HighlightItem & { key: string; status: ParcelStatus; parcel: LandParcel; group: Highlight };

export function linesOf(pack: LandPack, choice: string): Line[] {
  const parcels = new Map(pack.parcels.map((parcel) => [parcel.id, parcel]));
  return pack.highlights.filter((group) => (choice === "all" ? !group.around : group.id === choice))
    .flatMap((group) => group.items.map((item, index) => { const parcel = parcels.get(item.parcelId)!; return { ...item, key: `${group.id}/${index}`, status: parcel.status, parcel, group }; }));
}

/** The outline drawn on a survey. The same ground is shown from the other survey when this one has no outline. */
export const ringsOn = (line: HighlightItem, map: MapKind): Position[][] => (map === "cadastral" ? (line.old.length ? line.old : line.now) : line.now.length ? line.now : line.old);

/** Below this share an old number is more likely the few metres the two maps are apart than a real part of the plot. */
const REAL_SHARE = 15;
export const oldOnMaps = (parcel: LandParcel) => (parcel.oldOnMaps ?? []).filter((item) => item.percent >= REAL_SHARE);

const figures = (values: string[]) => values.flatMap((value) => value.match(/\d+/g) ?? []);
/** The old plots that this plot was cut from, or that it is. */
export function divisionsOf(pack: LandPack, parcel: LandParcel): Division[] {
  const old = new Set([...figures(parcel.oldPlots), ...oldOnMaps(parcel).map((item) => item.plot)]);
  return (pack.divisions ?? []).filter((item) => item.placeId === parcel.placeId && old.has(item.old));
}
export const pieceParcel = (pack: LandPack, placeId: string, plot?: string): LandParcel | undefined => (plot ? pack.parcels.find((parcel) => parcel.placeId === placeId && !parcel.plot.startsWith("Old") && parcel.plot === plot) ?? pack.parcels.find((parcel) => parcel.placeId === placeId && !parcel.plot.startsWith("Old") && figures([parcel.plot]).includes(plot)) : undefined);

/** Told apart by lightness as well as hue. Pieces after the last colour start again from the first. */
export const PIECE_COLOURS = ["#56B4E9", "#F0E442", "#CC79A7", "#009E73", "#E69F00", "#B8A1FF", "#FF7F6B", "#A6D854"];
export const pieceColour = (index: number) => PIECE_COLOURS[index % PIECE_COLOURS.length];

/** Each part of a divided old plot in its own colour, with the old plot's edge around them. */
export function pieceFeatures(pack: LandPack, divisions: Division[]): GeoJSON.Feature[] {
  const area = (ring: Position[]): GeoJSON.Polygon => ({ type: "Polygon", coordinates: [[...ring, ring[0]]] });
  return divisions.flatMap((division) => [
    ...division.pieces.flatMap((piece, index): GeoJSON.Feature[] => {
      const properties = { parcelId: pieceParcel(pack, division.placeId, piece.plot)?.id ?? "", colour: pieceColour(index) };
      return [
        { type: "Feature", properties: { ...properties, piece: true }, geometry: area(piece.ring) },
        { type: "Feature", properties: { ...properties, label: piece.plot ?? "?", other: `${piece.percent}%` }, geometry: { type: "Point", coordinates: centreOf(piece.ring) } },
      ];
    }),
    { type: "Feature", properties: { parcelId: "", before: true }, geometry: area(division.ring) },
  ]);
}

/** The neighbours a paper names, written on their side of the plot. */
export function neighbourFeatures(parcel: LandParcel, points: Position[], words: Record<"north" | "south" | "east" | "west", string>): GeoJSON.Feature[] {
  const named = parcel.boundaries[0];
  if (!named || points.length < 3) return [];
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [x, y, gap] = [(west + east) / 2, (south + north) / 2, 0.00006];
  const spots: Record<keyof typeof words, Position> = { north: [x, north + gap], south: [x, south - gap], east: [east + gap, y], west: [west - gap, y] };
  return (Object.keys(spots) as (keyof typeof words)[]).flatMap((side) => (named[side] ? [{ type: "Feature" as const, properties: { parcelId: "", colour: "#ffffff", label: `${words[side]}: ${named[side]}` }, geometry: { type: "Point" as const, coordinates: spots[side] } }] : []));
}

/** The plot's other number, under the one that belongs to the outline. ≈ marks a number worked out from the maps. */
function otherNumber(line: Line, shown: "old" | "new", words: { oldShort: string; newShort: string }): string {
  if (shown === "old") return line.nowPlots.length ? `${words.newShort} ${line.parcel.plot.startsWith("Old") ? "≈" : ""}${line.nowPlots.join(", ")}` : "";
  const known = line.parcel.oldPlots.length ? line.parcel.oldPlots : line.oldPlots;
  if (known.length) return `${words.oldShort} ${known.join(", ")}`;
  const worked = oldOnMaps(line.parcel);
  return worked.length ? `${words.oldShort} ≈${worked.map((item) => item.plot).join(", ")}` : "";
}

/** Where to look for a plot on a given map: its outline there, then its printed number, then its pin. */
export function pointsOf(pack: LandPack, id: string, map: MapKind): Position[] {
  const kind = map === "both" ? "revisional" : map;
  const parcel = pack.parcels.find((item) => item.id === id);
  const own = pack.shapes.filter((shape) => shape.parcelId === id);
  const onMap = own.filter((shape) => !shape.survey || shape.survey.map === kind).flatMap((shape) => shape.corners);
  if (onMap.length) return onMap;
  const marked = pack.highlights.flatMap((group) => group.items).filter((item) => item.parcelId === id).flatMap((item) => ringsOn(item, kind).flat());
  if (marked.length) return marked;
  const printed = parcel && kind !== "satellite" ? parcelSpots(pack, parcel, kind).map((spot) => spot.position) : [];
  const corners = own.flatMap((shape) => shape.corners);
  return printed.length ? printed : corners.length ? corners : parcel?.pin ? [parcel.pin.position] : [];
}

export function highlightFeatures(lines: Line[], map: MapKind, words: { oldShort: string; newShort: string }, selectedId?: string): GeoJSON.FeatureCollection {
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
    const prefix = own || !rings.length ? "" : newNumber ? words.newShort : words.oldShort;
    rings.forEach((ring, index) => {
      const key = JSON.stringify(ring);
      if (seen.has(key)) return;
      seen.set(key, { type: "Feature", properties: { ...properties, own }, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } });
      seen.set(`${key}/label`, { type: "Feature", properties: { ...properties, label: `${prefix} ${rings.length === numbers.length ? numbers[index] : index ? "" : numbers.join(", ")}`.trim(), other: otherNumber(line, newNumber ? "new" : "old", words) }, geometry: { type: "Point", coordinates: centreOf(ring) } });
    });
    if (!rings.length && line.parcel.pin) seen.set(`${line.parcelId}/pin`, { type: "Feature", properties: { ...properties, label: numbers.join(", ") || line.parcel.plot, spot: true }, geometry: { type: "Point", coordinates: line.parcel.pin.position } });
  }
  // With both maps on, the chosen plot also shows the old plot it was cut from.
  if (map === "both") for (const line of lines) if (line.parcelId === selectedId && line.now.length) for (const ring of line.old) seen.set(`before/${JSON.stringify(ring)}`, { type: "Feature", properties: { parcelId: "", status: line.status, before: true }, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } });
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

export function sheetFeatures(sheets: SurveySheet[], withAdded = false): { lines: GeoJSON.FeatureCollection; labels: GeoJSON.FeatureCollection } {
  const place = (sheet: SurveySheet, x: number, y: number): Position => [sheet.origin[0] + x / 1e6, sheet.origin[1] + y / 1e6];
  return {
    lines: { type: "FeatureCollection", features: sheets.flatMap((sheet) => [{ kind: sheet.survey as string, paths: sheet.lines }, ...(withAdded && sheet.added?.length ? [{ kind: "added", paths: sheet.added }] : [])].map(({ kind, paths }) => ({ type: "Feature" as const, properties: { survey: kind }, geometry: { type: "MultiLineString" as const, coordinates: paths.map((line) => {
      let [x, y] = line;
      const points = [place(sheet, x, y)];
      for (let index = 2; index + 1 < line.length; index += 2) { x += line[index]; y += line[index + 1]; points.push(place(sheet, x, y)); }
      return points;
    }) } }))) },
    labels: { type: "FeatureCollection", features: sheets.flatMap((sheet) => sheet.labels.map(([x, y, label]): GeoJSON.Feature => ({ type: "Feature", properties: { label, survey: sheet.survey }, geometry: { type: "Point", coordinates: place(sheet, x, y) } }))) },
  };
}

/** Metres east and north of the outline's own centre. */
export function inMetres(ring: Position[], centre = centreOf(ring)): [number, number][] {
  const east = 111_320 * Math.cos((centre[1] * Math.PI) / 180);
  return ring.map(([x, y]) => [(x - centre[0]) * east, (y - centre[1]) * 110_574]);
}
export const sideOf = (dismil: number) => Math.sqrt(dismil * SQUARE_METRES_PER_DISMIL);
