import type { Position } from "@/land/pack";

/** The middle of the map in web map coordinates, where the whole world is one square from 0 to 1. */
export type FlatView = { x: number; y: number; zoom: number };

export const toWorld = ([longitude, latitude]: Position): [number, number] => {
  const sine = Math.sin((latitude * Math.PI) / 180);
  return [longitude / 360 + 0.5, 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)];
};
export const fromWorld = ([x, y]: [number, number]): Position => [(x - 0.5) * 360, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];

/** The closest view that holds every point, with a margin. */
export function fitView(points: Position[], [width, height]: [number, number]): FlatView {
  const world = points.map(toWorld);
  const xs = world.map(([x]) => x);
  const ys = world.map(([, y]) => y);
  const range = (values: number[]) => [values.reduce((a, b) => Math.min(a, b)), values.reduce((a, b) => Math.max(a, b))];
  const [[west, east], [north, south]] = [range(xs), range(ys)];
  const room = (side: number) => Math.max(60, side - 80);
  const zoom = Math.min(17.5, Math.log2(Math.min(room(width) / Math.max(east - west, 1e-9), room(height) / Math.max(south - north, 1e-9)) / 256));
  return { x: (west + east) / 2, y: (north + south) / 2, zoom };
}
