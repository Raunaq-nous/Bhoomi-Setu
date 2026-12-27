import area from "@turf/area";
import type { LandPack, LandShape, Position } from "@/land/pack";

/** 1 acre is 4046.8564224 square metres and 100 dismil. */
export const SQUARE_METRES_PER_DISMIL = 40.468564224;
const EARTH_RADIUS_METRES = 6371008.8;
const FEET_PER_METRE = 3.280839895;

export const closeRing = (corners: Position[]): Position[] => (corners.length ? [...corners, corners[0]] : []);

export const areaSquareMetres = (corners: Position[]): number =>
  corners.length < 3 ? 0 : area({ type: "Polygon", coordinates: [closeRing(corners)] });

export const areaDismil = (corners: Position[]): number => areaSquareMetres(corners) / SQUARE_METRES_PER_DISMIL;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

export function distanceMetres([fromLongitude, fromLatitude]: Position, [toLongitude, toLatitude]: Position): number {
  const halfLatitude = radians(toLatitude - fromLatitude) / 2;
  const halfLongitude = radians(toLongitude - fromLongitude) / 2;
  const h = Math.sin(halfLatitude) ** 2 + Math.cos(radians(fromLatitude)) * Math.cos(radians(toLatitude)) * Math.sin(halfLongitude) ** 2;
  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Side lengths in order. Three or more corners include the closing side. */
export function sideLengths(corners: Position[]): number[] {
  const path = corners.length >= 3 ? closeRing(corners) : corners;
  return path.slice(1).map((corner, index) => distanceMetres(path[index], corner));
}

export const metresToFeet = (metres: number) => metres * FEET_PER_METRE;

export type LocalArea = { bigha: number; kattha: number; dhur: number };

/** 1 bigha is 20 kattha and 1 kattha is 20 dhur. The size of a kattha changes from district to district. */
export function toLocalArea(dismil: number, katthaDismil: number): LocalArea {
  const halfDhurs = Math.round((dismil / katthaDismil) * 40);
  return { bigha: Math.floor(halfDhurs / 800), kattha: Math.floor((halfDhurs % 800) / 40), dhur: (halfDhurs % 40) / 2 };
}

export const formatLocalArea = (dismil: number, katthaDismil: number): string => {
  const { bigha, kattha, dhur } = toLocalArea(dismil, katthaDismil);
  return `${bigha}-${kattha}-${dhur}`;
};

export const formatDismil = (dismil: number): string => `${Math.round(dismil * 100) / 100}`;

export const centreOf = (corners: Position[]): Position => [
  corners.reduce((sum, [longitude]) => sum + longitude, 0) / corners.length,
  corners.reduce((sum, [, latitude]) => sum + latitude, 0) / corners.length,
];

const turn = (a: Position, b: Position, c: Position) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** A boundary whose sides cross has no single area, so it must be fixed before it is measured. */
export function sidesCross(corners: Position[]): boolean {
  const count = corners.length;
  for (let first = 0; first < count; first += 1) {
    for (let second = first + 2; second < count; second += 1) {
      if (first === 0 && second === count - 1) continue;
      const [a, b, c, d] = [corners[first], corners[first + 1], corners[second], corners[(second + 1) % count]];
      if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return true;
    }
  }
  return false;
}

/** Straight-line metres and the compass quarter (0 north, 1 north-east … 7 north-west) from one place to another. */
export function wayTo([x1, y1]: Position, [x2, y2]: Position): { metres: number; quarter: number } {
  const east = (x2 - x1) * 111_320 * Math.cos((((y1 + y2) / 2) * Math.PI) / 180);
  const north = (y2 - y1) * 110_574;
  return { metres: Math.hypot(east, north), quarter: (Math.round(Math.atan2(east, north) / (Math.PI / 4)) + 8) % 8 };
}

/** Google's own close satellite picture, often finer than the free one in this app. */
export const googleSatelliteUrl = ([longitude, latitude]: Position) => `https://www.google.com/maps/@?api=1&map_action=map&center=${latitude},${longitude}&zoom=20&basemap=satellite`;
export const googleWayUrl = (from: Position, to: Position) => `https://www.google.com/maps/dir/?api=1&origin=${from[1]},${from[0]}&destination=${to[1]},${to[0]}`;
export const googleEarthUrl = ([longitude, latitude]: Position) => `https://earth.google.com/web/@${latitude},${longitude},50a,600d,35y,0h,0t,0r`;
export const googleMapsUrl = ([longitude, latitude]: Position) => `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

const escapeXml = (value: string) => value.replace(/[<>&"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** KML opens in Google Earth, on the web and on the desktop. Coordinates are longitude, latitude, height. */
export function toKml(pack: LandPack, shapes: LandShape[], parcelIds?: string[]): string {
  const wanted = parcelIds && new Set(parcelIds);
  const placeNames = new Map(pack.places.map((place) => [place.id, place.name]));
  const pins = pack.parcels
    .filter((parcel) => parcel.pin && (!wanted || wanted.has(parcel.id)))
    .map((parcel) => `<Placemark><name>${escapeXml(`${placeNames.get(parcel.placeId)} ${parcel.plot}`)}</name><Point><coordinates>${parcel.pin!.position.join(",")},0</coordinates></Point></Placemark>`);
  const polygons = shapes
    .filter((shape) => !wanted || (shape.parcelId && wanted.has(shape.parcelId)))
    .map((shape) => `<Placemark><name>${escapeXml(shape.name)}</name><styleUrl>#plot</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${closeRing(shape.corners).map((corner) => `${corner.join(",")},0`).join(" ")}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escapeXml(pack.title)}</name><Style id="plot"><LineStyle><color>ff1df3c9</color><width>3</width></LineStyle><PolyStyle><color>551df3c9</color></PolyStyle></Style>${[...pins, ...polygons].join("")}</Document></kml>`;
}

/** Reads the outer boundary of each polygon in a KML file, for example one drawn in Google Earth. */
export function readKmlPolygons(kml: string): Position[][] {
  const polygons: Position[][] = [];
  for (const [, polygon] of kml.matchAll(/<(?:\w+:)?Polygon\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Polygon>/g)) {
    const outer = /<(?:\w+:)?outerBoundaryIs\b[^>]*>[\s\S]*?<(?:\w+:)?coordinates>([\s\S]*?)<\/(?:\w+:)?coordinates>/.exec(polygon);
    if (!outer) continue;
    const corners = outer[1].trim().split(/\s+/).map((entry) => entry.split(",").map(Number)).filter(([longitude, latitude]) => Number.isFinite(longitude) && Number.isFinite(latitude) && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90).map(([longitude, latitude]): Position => [longitude, latitude]);
    const [first, last] = [corners[0], corners.at(-1)];
    if (corners.length > 1 && first && last && first[0] === last[0] && first[1] === last[1]) corners.pop();
    if (corners.length >= 3) polygons.push(corners);
  }
  return polygons;
}
