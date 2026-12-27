"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { Position } from "@/land/pack";
import { CURRENT_IMAGERY_TILES, IMAGERY_CREDIT, loadPicture } from "@/land/imagery";
import { fitView, fromWorld, toWorld, type FlatView } from "@/land/flat-view";
import { isInside } from "@/land/photos";
import type { LandMapProps } from "@/components/land/land-map";

const OLD_COLOUR = "#FF9F1C";
const ADDED_COLOUR = "#FF4FD8";
const tint = (feature: GeoJSON.Feature): string => feature.properties?.colour ?? COLOURS[feature.properties?.status] ?? "#8FD3FF";

const TILE = 256;
/** Lines are kept in the pixels of this zoom, near their own origin, so that they stay sharp when enlarged. */
const LINE_ZOOM = 16;
const COLOURS: Record<string, string> = { held: "#7DC242", "part-sold": "#F2A23A", sold: "#E5483B", unclear: "#D9E33B", "record-only": "#8FD3FF", neighbour: "#C9B8FF" };
const INDIA: Position = [82.5, 22.5];
const clamp = (zoom: number) => Math.min(21, Math.max(1, zoom));

/** A plain map for browsers that cannot start the 3D one. Same plots, lines and photos, without the globe or a laid-over scan. */
export function FlatMap(props: LandMapProps) {
  const { t, sheet, highlights, shapes, parcels, photos, draft, paper, tiles, focus, centre, selectedId, villages, home, way } = props;
  const frame = useRef<HTMLDivElement>(null);
  const moving = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pictures = useRef(new Map<string, ImageBitmap | "waiting" | "none">());
  const loading = useRef(new AbortController());
  const fingers = useRef(new Map<number, [number, number]>());
  const gesture = useRef<{ x: number; y: number; scale: number; moved: boolean; from?: { middle: [number, number]; spread: number } }>({ x: 0, y: 0, scale: 1, moved: false });
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [arrived, setArrived] = useState(0);
  const [manual, setManual] = useState<{ view: FlatView; key: number } | null>(null);
  const focusKey = focus?.key ?? -1;
  const fitted = useMemo(() => fitView(focus?.points.length ? focus.points : [centre], size), [focus, centre, size]);
  // A new focus takes over from wherever the person had moved to.
  const view = manual && manual.key === focusKey ? manual.view : fitted;
  const setView = (next: FlatView) => setManual({ view: { ...next, zoom: clamp(next.zoom) }, key: focusKey });

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const watcher = new ResizeObserver(() => setSize([element.clientWidth, element.clientHeight]));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);

  const place = (position: Position): [number, number] => {
    const world = TILE * 2 ** view.zoom;
    const [x, y] = toWorld(position);
    return [(x - view.x) * world + size[0] / 2, (y - view.y) * world + size[1] / 2];
  };
  const ground = (x: number, y: number): Position => { const world = TILE * 2 ** view.zoom; return fromWorld([view.x + (x - size[0] / 2) / world, view.y + (y - size[1] / 2) / world]); };

  const paths = useMemo(() => sheet.lines.features.map((feature) => {
    const lines = (feature.geometry as GeoJSON.MultiLineString).coordinates as Position[][];
    const world = TILE * 2 ** LINE_ZOOM;
    const origin = toWorld(lines[0]?.[0] ?? [0, 0]);
    const path = new Path2D();
    for (const line of lines) line.forEach((point, index) => { const [x, y] = toWorld(point); const at = [(x - origin[0]) * world, (y - origin[1]) * world] as const; if (index) path.lineTo(...at); else path.moveTo(...at); });
    return { origin, path, survey: feature.properties?.survey as string | undefined };
  }), [sheet.lines]);

  // Moving away stops the pictures still on their way. One picture arriving must not stop the others.
  useEffect(() => {
    const cache = pictures.current;
    loading.current = new AbortController();
    const mine = loading.current;
    return () => { mine.abort(); for (const [url, picture] of cache) if (picture === "waiting") cache.delete(url); };
  }, [view, size, tiles]);

  useEffect(() => {
    const element = canvas.current;
    const [width, height] = size;
    if (!element || !width) return;
    if (moving.current) moving.current.style.transform = "";
    const density = Math.min(3, window.devicePixelRatio || 1);
    element.width = width * density;
    element.height = height * density;
    const context = element.getContext("2d");
    if (!context) return;
    context.setTransform(density, 0, 0, density, 0, 0);
    context.fillStyle = "#59604f";
    context.fillRect(0, 0, width, height);
    const world = TILE * 2 ** view.zoom;
    const at = (position: Position): [number, number] => { const [x, y] = toWorld(position); return [(x - view.x) * world + width / 2, (y - view.y) * world + height / 2]; };

    const level = Math.min(19, Math.max(0, Math.round(view.zoom + Math.log2(density))));
    const count = 2 ** level;
    const span = world / count;
    const first = [Math.floor((view.x * world - width / 2) / span), Math.floor((view.y * world - height / 2) / span)];
    const last = [Math.floor((view.x * world + width / 2) / span), Math.floor((view.y * world + height / 2) / span)];
    const { signal } = loading.current;
    const cache = pictures.current;
    const ask = (z: number, x: number, y: number) => {
      const url = (tiles ?? CURRENT_IMAGERY_TILES).replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
      const known = cache.get(url);
      if (known) return known;
      cache.set(url, "waiting");
      loadPicture(url, signal).then((picture) => { cache.set(url, picture); setArrived((old) => old + 1); }).catch(() => { if (!signal.aborted) { cache.set(url, "none"); setArrived((old) => old + 1); } });
      return "waiting";
    };
    for (let row = Math.max(0, first[1]); row <= Math.min(count - 1, last[1]); row += 1) for (let column = first[0]; column <= last[0]; column += 1) {
      const x = ((column % count) + count) % count;
      // Where there is no close picture, the nearest wider one is enlarged.
      for (let up = 0; up <= Math.min(level, 6); up += 1) {
        const picture = ask(level - up, x >> up, row >> up);
        if (picture === "waiting") { if (up === 0) { const wider = level > 3 && ask(level - 3, x >> 3, row >> 3); if (wider instanceof ImageBitmap) { const part = TILE / 8; context.drawImage(wider, (x % 8) * part, (row % 8) * part, part, part, column * span - view.x * world + width / 2, row * span - view.y * world + height / 2, span + 0.5, span + 0.5); } } break; }
        if (picture === "none") continue;
        const parts = 2 ** up;
        const part = TILE / parts;
        context.drawImage(picture, (x % parts) * part, (row % parts) * part, part, part, column * span - view.x * world + width / 2, row * span - view.y * world + height / 2, span + 0.5, span + 0.5);
        break;
      }
    }
    if (paper > 0) { context.globalAlpha = paper; context.fillStyle = "#F4EFE2"; context.fillRect(0, 0, width, height); context.globalAlpha = 1; }

    const ringPath = (ring: Position[]) => { context.beginPath(); ring.forEach((point, index) => { const [x, y] = at(point); if (index) context.lineTo(x, y); else context.moveTo(x, y); }); context.closePath(); };
    const areas = highlights.features.filter((feature) => feature.geometry.type === "Polygon");
    for (const feature of areas) {
      if (feature.properties?.before) continue;
      ringPath((feature.geometry as GeoJSON.Polygon).coordinates[0] as Position[]);
      // Close in, the ground matters more than the colour, and the outline is enough.
      context.globalAlpha = feature.properties?.piece ? 0.45 : view.zoom > 17.5 ? 0.12 : feature.properties?.chosen ? 0.6 : feature.properties?.own ? 0.45 : 0.3;
      context.fillStyle = tint(feature);
      context.fill();
    }
    context.globalAlpha = 1;
    const dark = paper > 0.45;
    const both = new Set(paths.map((item) => item.survey)).size > 1;
    if (view.zoom > 11) for (const { origin, path, survey } of paths) {
      const scale = 2 ** (view.zoom - LINE_ZOOM);
      context.save();
      context.translate((origin[0] - view.x) * world + width / 2, (origin[1] - view.y) * world + height / 2);
      context.scale(scale, scale);
      const thick = view.zoom < 14 ? 0.5 : view.zoom < 16.5 ? 1 : 1.6;
      if (!dark && view.zoom > 14) { context.strokeStyle = "rgba(16,19,15,.55)"; context.lineWidth = (thick + 2) / scale; context.stroke(path); }
      context.strokeStyle = survey === "added" ? ADDED_COLOUR : both && survey === "cadastral" ? OLD_COLOUR : dark ? "#3b3a33" : "#ffffff";
      context.lineWidth = thick / scale;
      context.stroke(path);
      context.restore();
    }
    for (const feature of areas) { ringPath((feature.geometry as GeoJSON.Polygon).coordinates[0] as Position[]); context.strokeStyle = feature.properties?.before ? OLD_COLOUR : feature.properties?.chosen ? "#ffffff" : tint(feature); context.lineWidth = feature.properties?.chosen || feature.properties?.before ? 5 : view.zoom < 14 ? 1.5 : 2.5; context.stroke(); }
    for (const shape of shapes) { ringPath(shape.corners); context.setLineDash(shape.survey ? [8, 5] : []); context.strokeStyle = shape.survey ? "#FFD75E" : "#C9F31D"; context.lineWidth = shape.parcelId && shape.parcelId === selectedId ? 4 : 2; context.stroke(); }
    context.setLineDash([]);

    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineJoin = "round";
    const taken: [number, number, number, number][] = [];
    const write = (feature: GeoJSON.Feature, font: number, ink: string, edge: string) => {
      const label = String(feature.properties?.label ?? "");
      const other = view.zoom >= 17 ? String(feature.properties?.other ?? "") : "";
      const [x, y] = at((feature.geometry as GeoJSON.Point).coordinates as Position);
      if (!label || x < 0 || y < 0 || x > width || y > height) return;
      context.font = `600 ${font}px sans-serif`;
      const half = Math.max(context.measureText(label).width, context.measureText(other).width) / 2 + 2;
      const box: [number, number, number, number] = [x - half, y - font * 0.6, x + half, y + font * (other ? 1.8 : 0.6)];
      if (taken.some(([left, top, right, bottom]) => box[0] < right && box[2] > left && box[1] < bottom && box[3] > top)) return;
      taken.push(box);
      context.strokeStyle = edge; context.lineWidth = 4; context.fillStyle = ink;
      [label, other].forEach((words, index) => { if (!words) return; context.strokeText(words, x, y + index * font * 1.2); context.fillText(words, x, y + index * font * 1.2); });
    };
    for (const feature of highlights.features) if (feature.properties?.spot && view.zoom > 11) { const [x, y] = at((feature.geometry as GeoJSON.Point).coordinates as Position); context.beginPath(); context.arc(x, y, 6, 0, 7); context.fillStyle = COLOURS[feature.properties.status]; context.fill(); context.strokeStyle = "#1C1E1C"; context.lineWidth = 1.5; context.stroke(); }
    if (view.zoom >= 14.5) for (const feature of highlights.features) if (feature.geometry.type === "Point") write(feature, 14, "#1C1E1C", tint(feature));
    if (view.zoom >= 16) for (const feature of sheet.labels.features) write(feature, 12, both && feature.properties?.survey === "cadastral" ? (dark ? "#a85a00" : OLD_COLOUR) : dark ? "#2b2a25" : "#ffffff", dark ? "#F4EFE2" : "#10130f");
    if (way.length > 1) { const [from, to] = [at(way[0]), at(way[1])]; context.beginPath(); context.moveTo(...from); context.lineTo(...to); context.setLineDash([6, 6]); context.strokeStyle = "#ffffff"; context.lineWidth = 3; context.stroke(); context.setLineDash([]); }
    if (draft && draft.length > 1) { ringPath(draft); context.fillStyle = "rgba(255,255,255,.25)"; context.fill(); context.strokeStyle = "#ffffff"; context.lineWidth = 3; context.stroke(); }
  }, [size, view, arrived, tiles, paper, highlights, paths, shapes, sheet.labels, selectedId, draft, way]);

  const latest = useRef(props);
  useEffect(() => { latest.current = props; });
  useEffect(() => {
    if (!size[0]) return;
    const world = TILE * 2 ** view.zoom;
    const corner = (x: number, y: number) => fromWorld([view.x + (x * size[0]) / 2 / world, view.y + (y * size[1]) / 2 / world]);
    latest.current.onView([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]);
  }, [view, size]);

  const local = (event: { clientX: number; clientY: number }): [number, number] => { const box = frame.current!.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  const grip = () => { const points = [...fingers.current.values()]; const [a, b = a] = points; return { middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number], spread: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };
  const settle = () => {
    const { x, y, scale, from } = gesture.current;
    if (!from || (!x && !y && scale === 1)) return;
    const world = TILE * 2 ** view.zoom;
    // The point that was under the fingers stays under them.
    const [fx, fy] = [from.middle[0] - size[0] / 2, from.middle[1] - size[1] / 2];
    const zoom = clamp(view.zoom + Math.log2(scale));
    const next = TILE * 2 ** zoom;
    setView({ zoom, x: view.x + fx / world - (fx + x) / next, y: view.y + fy / world - (fy + y) / next });
  };
  const begin = () => { gesture.current = { ...gesture.current, x: 0, y: 0, scale: 1, from: fingers.current.size ? grip() : undefined }; };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.target !== canvas.current) return;
    canvas.current.setPointerCapture(event.pointerId);
    if (fingers.current.size) settle(); else gesture.current.moved = false;
    fingers.current.set(event.pointerId, local(event));
    if (fingers.current.size > 1) gesture.current.moved = true;
    begin();
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(event.pointerId)) return;
    fingers.current.set(event.pointerId, local(event));
    const now = grip();
    const { from } = gesture.current;
    if (!from) return;
    const scale = from.spread > 10 ? now.spread / from.spread : 1;
    const [x, y] = [now.middle[0] - from.middle[0], now.middle[1] - from.middle[1]];
    if (Math.hypot(x, y) > 6) gesture.current.moved = true;
    if (!gesture.current.moved) return;
    gesture.current = { ...gesture.current, x, y, scale };
    if (moving.current) { moving.current.style.transformOrigin = `${from.middle[0]}px ${from.middle[1]}px`; moving.current.style.transform = `translate(${x}px, ${y}px) scale(${scale})`; }
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(event.pointerId)) return;
    const point = fingers.current.get(event.pointerId)!;
    settle();
    fingers.current.delete(event.pointerId);
    const { moved } = gesture.current;
    begin();
    if (moved || fingers.current.size || event.type === "pointercancel") return;
    const position = ground(...point);
    if (props.placing) { props.onPlace(position); return; }
    if (draft) { props.onDraft([...draft, position]); return; }
    const near = highlights.features.find((feature) => feature.properties?.spot && (() => { const [x, y] = place((feature.geometry as GeoJSON.Point).coordinates as Position); return Math.hypot(x - point[0], y - point[1]) < 14; })());
    const inside = near ?? highlights.features.find((feature) => feature.geometry.type === "Polygon" && isInside(position, (feature.geometry.coordinates[0] as Position[]).slice(0, -1)));
    const id = inside?.properties?.parcelId ?? shapes.find((shape) => shape.parcelId && isInside(position, shape.corners))?.parcelId;
    if (id) props.onSelect(id);
  };
  const dragCorner = (index: number) => ({
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; const [x, y] = local(event); event.currentTarget.style.left = `${x}px`; event.currentTarget.style.top = `${y}px`; },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => { const position = ground(...local(event)); props.onDraft((draft ?? []).map((old, at) => (at === index ? position : old))); },
  });
  const spot = (position: Position) => { const [left, top] = place(position); return { left, top }; };
  const seen = (position: Position) => { const [x, y] = place(position); return x > -60 && y > -60 && x < size[0] + 60 && y < size[1] + 60; };
  const close = view.zoom >= 11.5;

  return (
    <div className="land-map">
      <div ref={frame} className={`land-flat${draft || props.placing ? " drawing" : ""}`} role="region" aria-label={t.mapLabel} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div ref={moving} className="land-flat-moving">
          <canvas ref={canvas} />
          {size[0] > 0 && close && parcels.map((parcel) => parcel.pin && seen(parcel.pin.position) && <button key={parcel.id} type="button" className={`land-pin land-${parcel.status}${parcel.id === selectedId ? " chosen" : ""}`} style={spot(parcel.pin.position)} onClick={() => { if (!draft) props.onSelect(parcel.id); }}>{parcel.plot}</button>)}
          {size[0] > 0 && close && home && seen(home.position) && <div className="land-home-pin" style={spot(home.position)}>⌂ {home.name}</div>}
          {size[0] > 0 && !close && villages.map((village) => { const middle = fitView(village.points, size); return <button key={village.id} type="button" className="land-village" style={spot(fromWorld([middle.x, middle.y]))} onClick={() => setView(middle)}>{village.label}</button>; })}
          {size[0] > 0 && close && photos.map((photo) => seen(photo.position) && <button key={photo.id} type="button" className="land-photo-pin" aria-label={photo.label} style={{ ...spot(photo.position), ...(photo.thumb ? { backgroundImage: `url("${photo.thumb}")` } : {}) }} onClick={() => props.onPhoto(photo.id)} />)}
          {size[0] > 0 && draft?.map((corner, index) => <div key={index} className="land-handle corner" style={spot(corner)} {...dragCorner(index)}>{index + 1}</div>)}
        </div>
      </div>
      <div className="land-flat-zoom">
        <button type="button" aria-label={t.zoomIn} onClick={() => setView({ ...view, zoom: view.zoom + 1 })}>+</button>
        <button type="button" aria-label={t.zoomOut} onClick={() => setView({ ...view, zoom: view.zoom - 1 })}>−</button>
      </div>
      <div className="land-map-buttons">
        {home && <button type="button" onClick={() => { const [x, y] = toWorld(home.position); setView({ x, y, zoom: 18 }); }}>⌂ {t.homeGo}</button>}
        <button type="button" onClick={() => { const [x, y] = toWorld(INDIA); setView({ x, y, zoom: 4 }); }}>{t.above}</button>
        {villages.length > 0 && <button type="button" onClick={() => setView(fitView(villages.flatMap((village) => village.points), size))}>{t.allVillages}</button>}
      </div>
      <small className="land-flat-credit">{IMAGERY_CREDIT}</small>
    </div>
  );
}
