"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, ImageSource, Map as MapLibreMap, Marker, RasterTileSource } from "maplibre-gl";
import { loadMapLibrary } from "@/lib/map-library";
import type { LandParcel, LandShape, Position } from "@/land/pack";
import { CURRENT_IMAGERY_TILES, IMAGERY_PROTOCOL, IMAGERY_CREDIT, loadPicture } from "@/land/imagery";
import { FlatMap } from "@/components/land/flat-map";
import { closeRing } from "@/land/measure";
import type { LandCopy } from "@/land/copy";

export type MapOverlay = { url: string; corners: Position[]; opacity: number; moving: boolean };
type Quad = [Position, Position, Position, Position];
type Library = typeof import("maplibre-gl");

export type LandMapProps = {
  t: LandCopy;
  parcels: LandParcel[];
  shapes: LandShape[];
  selectedId?: string;
  centre: Position;
  focus?: { points: Position[]; key: number };
  tiles?: string;
  draft: Position[] | null;
  overlay: MapOverlay | null;
  /** Official survey lines and numbers for the chosen map, already placed. */
  sheet: { lines: GeoJSON.FeatureCollection; labels: GeoJSON.FeatureCollection };
  /** 0 shows the satellite picture, 1 shows plain paper. */
  paper: number;
  highlights: GeoJSON.FeatureCollection;
  /** Shown in place of the villages when they are too close together to tell apart. */
  allLand: string;
  villages: { id: string; label: string; points: Position[] }[];
  /** Where the map starts, and the straight line from there to the chosen plot. */
  home?: { name: string; position: Position };
  way: Position[];
  photos: { id: string; label: string; thumb?: string; position: Position }[];
  /** The next tap on the map gives a photo its place. */
  placing: boolean;
  onPhoto: (id: string) => void;
  onPlace: (position: Position) => void;
  onSelect: (parcelId: string) => void;
  onDraft: (corners: Position[]) => void;
  onOverlayCorners: (corners: Position[]) => void;
  onView: (bounds: Quad) => void;
};

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });

const shapeFeatures = (shapes: LandShape[], selectedId?: string) =>
  collection(shapes.map((shape) => ({ type: "Feature", properties: { survey: Boolean(shape.survey), chosen: Boolean(selectedId) && shape.parcelId === selectedId, parcelId: shape.parcelId ?? "" }, geometry: { type: "Polygon", coordinates: [closeRing(shape.corners)] } })));

const draftFeatures = (corners: Position[]) =>
  collection(corners.length < 2 ? [] : [{ type: "Feature", properties: {}, geometry: corners.length === 2 ? { type: "LineString", coordinates: corners } : { type: "Polygon", coordinates: [closeRing(corners)] } }]);

const FAR = 11.5;
/** Lines and numbers of the first survey, when both surveys are on. */
const OLD_COLOUR = "#FF9F1C";
/** Boundaries that only the later survey has. */
const ADDED_COLOUR = "#FF4FD8";
const INDIA: Position = [82.5, 22.5];
const statusColour = ["case", ["has", "colour"], ["get", "colour"], ["match", ["get", "status"], "held", "#7DC242", "part-sold", "#F2A23A", "sold", "#E5483B", "unclear", "#D9E33B", "neighbour", "#C9B8FF", "#8FD3FF"]] as unknown as string;

const pinElement = (label: string, chosen: boolean, status: string) => {
  const element = document.createElement("button");
  element.type = "button";
  element.className = `land-pin land-${status}${chosen ? " chosen" : ""}`;
  element.textContent = label;
  return element;
};

const handleElement = (label: string, kind: string) => {
  const element = document.createElement("div");
  element.className = `land-handle ${kind}`;
  element.textContent = label;
  return element;
};

export function LandMap(props: LandMapProps) {
  const { t, parcels, shapes, selectedId, focus, tiles, draft, overlay, centre, sheet, paper, highlights, villages, allLand, photos, placing, home, way } = props;
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const start = useRef({ centre, focus });
  const [loaded, setLoaded] = useState<{ map: MapLibreMap; library: Library } | null>(null);
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [tilesFailed, setTilesFailed] = useState(false);
  const both = new Set(sheet.lines.features.map((feature) => feature.properties?.survey)).size > 1;
  const [distance, setDistance] = useState<"" | " far" | " far space">("");

  useEffect(() => { latest.current = props; });

  useEffect(() => {
    let disposed = false;
    let map: MapLibreMap | undefined;
    let watch: ReturnType<typeof setInterval> | undefined;
    void (async () => {
      try {
        const library = await loadMapLibrary();
        if (disposed || !container.current) return;
        library.addProtocol(IMAGERY_PROTOCOL, async ({ url }, controller) => ({ data: await loadPicture(url, controller.signal) }));
        const instance = new library.Map({
          container: container.current,
          center: start.current.focus?.points[0] ?? start.current.centre,
          zoom: 15,
          maxZoom: 21,
          style: {
            version: 8,
            projection: { type: "globe" },
            sources: {
              "sheet-lines": { type: "geojson", data: collection([]) },
              "sheet-labels": { type: "geojson", data: collection([]) },
              highlights: { type: "geojson", data: collection([]) },
              imagery: { type: "raster", tiles: [CURRENT_IMAGERY_TILES], // Tiles are drawn at half size: phone screens have two or three dots where a computer has one.
              tileSize: 128, maxzoom: 19, attribution: IMAGERY_CREDIT },
              shapes: { type: "geojson", data: collection([]) },
              way: { type: "geojson", data: collection([]) },
              draft: { type: "geojson", data: collection([]) },
            },
            layers: [
              { id: "ground", type: "background", paint: { "background-color": "#59604f" } },
              { id: "imagery", type: "raster", source: "imagery" },
              { id: "paper", type: "background", paint: { "background-color": "#F4EFE2", "background-opacity": 0 } },
              { id: "shape-fill", type: "fill", source: "shapes", paint: { "fill-color": ["case", ["get", "survey"], "#FFD75E", "#C9F31D"], "fill-opacity": ["case", ["get", "chosen"], 0.35, 0.15] } },
              { id: "shape-line", type: "line", source: "shapes", filter: ["!", ["get", "survey"]], paint: { "line-color": "#C9F31D", "line-width": ["case", ["get", "chosen"], 4, 2] } },
              { id: "survey-line", type: "line", source: "shapes", filter: ["get", "survey"], paint: { "line-color": "#FFD75E", "line-dasharray": [2, 1.2], "line-width": ["case", ["get", "chosen"], 4, 2] } },
              { id: "high-fill", type: "fill", source: "highlights", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": statusColour, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 15.5, ["case", ["has", "before"], 0, ["has", "piece"], 0.5, ["to-boolean", ["get", "chosen"]], 0.6, ["to-boolean", ["get", "own"]], 0.45, 0.3], 17.5, ["case", ["has", "before"], 0, ["has", "piece"], 0.45, 0.1]] } },
              { id: "sheet-casing", type: "line", source: "sheet-lines", minzoom: 11, paint: { "line-color": "#10130f", "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 18, 4], "line-opacity": 0.55 } },
              { id: "sheet-line", type: "line", source: "sheet-lines", minzoom: 11, paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.4, 18, 1.8] } },
              { id: "sheet-old", type: "line", source: "sheet-lines", minzoom: 11, filter: ["==", ["get", "survey"], "cadastral"], layout: { visibility: "none" }, paint: { "line-color": OLD_COLOUR, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.6, 18, 2.6] } },
              { id: "sheet-added", type: "line", source: "sheet-lines", minzoom: 11, filter: ["==", ["get", "survey"], "added"], paint: { "line-color": ADDED_COLOUR, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 18, 3] } },
              { id: "high-line", type: "line", source: "highlights", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": ["case", ["has", "before"], OLD_COLOUR, ["to-boolean", ["get", "chosen"]], "#ffffff", statusColour], "line-width": ["case", ["any", ["has", "before"], ["to-boolean", ["get", "chosen"]]], 5, 2.5] } },
              { id: "way", type: "line", source: "way", paint: { "line-color": "#ffffff", "line-width": 3, "line-dasharray": [1.5, 1.5] } },
              { id: "high-spot", type: "circle", source: "highlights", minzoom: FAR, filter: ["has", "spot"], paint: { "circle-color": statusColour, "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 4, 16, 8], "circle-stroke-color": "#1C1E1C", "circle-stroke-width": 1.5 } },
              { id: "sheet-label", type: "symbol", source: "sheet-labels", minzoom: 15.5, layout: { "text-field": ["get", "label"], "text-size": ["interpolate", ["linear"], ["zoom"], 15.5, 9, 18, 14], "text-padding": 1 }, paint: { "text-color": "#ffffff", "text-halo-color": "#10130f", "text-halo-width": 1.4 } },
              { id: "high-label", type: "symbol", source: "highlights", minzoom: 13.5, filter: ["==", ["geometry-type"], "Point"], layout: { "text-field": ["step", ["zoom"], ["get", "label"], 16, ["case", ["==", ["coalesce", ["get", "other"], ""], ""], ["get", "label"], ["concat", ["get", "label"], "\n", ["get", "other"]]]], "text-size": ["interpolate", ["linear"], ["zoom"], 13.5, 11, 18, 16], "text-padding": 1 }, paint: { "text-color": "#1C1E1C", "text-halo-color": statusColour, "text-halo-width": 3 } },
              { id: "draft-fill", type: "fill", source: "draft", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#ffffff", "fill-opacity": 0.25 } },
              { id: "draft-line", type: "line", source: "draft", paint: { "line-color": "#ffffff", "line-width": 3 } },
            ],
          },
        });
        map = instance;
        // Phones take the graphics away from a page in the background. If they do not come back soon, the plain map steps in.
        instance.on("webglcontextlost", () => { let waited = 0; clearInterval(watch); watch = setInterval(() => { if (document.hidden) return; waited += 1; if (waited > 4) { clearInterval(watch); if (!disposed) setFailed("graphics lost"); } }, 1000); });
        instance.on("webglcontextrestored", () => clearInterval(watch));
        instance.addControl(new library.NavigationControl({ visualizePitch: true }), "top-right");
        instance.addControl(new library.ScaleControl({ maxWidth: 120 }), "bottom-right");
        instance.on("click", (event) => {
          const { draft: corners, onDraft, onSelect, placing: waiting, onPlace } = latest.current;
          if (waiting) { onPlace([event.lngLat.lng, event.lngLat.lat]); return; }
          if (corners) { onDraft([...corners, [event.lngLat.lng, event.lngLat.lat]]); return; }
          const parcelId = instance.queryRenderedFeatures(event.point, { layers: ["high-spot", "high-label", "high-fill", "shape-fill"] }).find((feature) => feature.properties.parcelId)?.properties.parcelId;
          if (parcelId) onSelect(parcelId);
        });
        const reportView = () => {
          const bounds = instance.getBounds();
          latest.current.onView([bounds.getNorthWest(), bounds.getNorthEast(), bounds.getSouthEast(), bounds.getSouthWest()].map(({ lng, lat }): Position => [lng, lat]) as Quad);
        };
        instance.on("moveend", reportView);
        instance.on("zoom", () => setDistance(instance.getZoom() < 9 ? " far space" : instance.getZoom() < FAR ? " far" : ""));
        instance.on("error", (event) => {
          if ((event as { sourceId?: string }).sourceId === "imagery" && !/abort/i.test(event.error?.message ?? "")) setTilesFailed(true);
        });
        instance.on("data", (event) => { if ("sourceId" in event && event.sourceId === "imagery" && "tile" in event && event.tile) setTilesFailed(false); });
        instance.once("style.load", () => { if (!disposed) { reportView(); setLoaded({ map: instance, library }); } });
      } catch (error) {
        if (!disposed) setFailed(error instanceof Error ? error.message.slice(0, 160) || "error" : "error");
      }
    })();
    return () => { disposed = true; clearInterval(watch); setLoaded(null); map?.remove(); };
  }, [attempt]);

  useEffect(() => { loaded?.map.getSource<RasterTileSource>("imagery")?.setTiles([tiles ?? CURRENT_IMAGERY_TILES]); }, [loaded, tiles]);
  useEffect(() => { loaded?.map.getSource<GeoJSONSource>("shapes")?.setData(shapeFeatures(shapes, selectedId)); }, [loaded, shapes, selectedId]);
  useEffect(() => { loaded?.map.getSource<GeoJSONSource>("highlights")?.setData(highlights); }, [loaded, highlights]);
  useEffect(() => { loaded?.map.getSource<GeoJSONSource>("sheet-lines")?.setData(sheet.lines); loaded?.map.getSource<GeoJSONSource>("sheet-labels")?.setData(sheet.labels); }, [loaded, sheet]);
  useEffect(() => { loaded?.map.getSource<GeoJSONSource>("way")?.setData(collection(way.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: way } }] : [])); }, [loaded, way]);
  useEffect(() => {
    if (!loaded || !home) return;
    const element = document.createElement("div");
    element.className = "land-home-pin";
    element.textContent = `⌂ ${home.name}`;
    const marker = new loaded.library.Marker({ element, anchor: "bottom" }).setLngLat(home.position).addTo(loaded.map);
    return () => { marker.remove(); };
  }, [loaded, home]);
  useEffect(() => {
    if (!loaded) return;
    const { map } = loaded;
    const dark = paper > 0.45;
    map.setLayoutProperty("sheet-old", "visibility", both ? "visible" : "none");
    map.setPaintProperty("paper", "background-opacity", paper);
    map.setPaintProperty("sheet-line", "line-color", dark ? "#3b3a33" : "#ffffff");
    map.setPaintProperty("sheet-casing", "line-opacity", dark ? 0 : 0.55);
    map.setPaintProperty("sheet-label", "text-color", both ? ["match", ["get", "survey"], "cadastral", dark ? "#a85a00" : OLD_COLOUR, dark ? "#2b2a25" : "#ffffff"] : dark ? "#2b2a25" : "#ffffff");
    map.setPaintProperty("sheet-label", "text-halo-color", dark ? "#F4EFE2" : "#10130f");
  }, [loaded, paper, both]);
  useEffect(() => { loaded?.map.getSource<GeoJSONSource>("draft")?.setData(draftFeatures(draft ?? [])); }, [loaded, draft]);

  useEffect(() => {
    if (!loaded) return;
    const markers: Marker[] = parcels.flatMap((parcel) => {
      if (!parcel.pin) return [];
      const element = pinElement(parcel.plot, parcel.id === selectedId, parcel.status);
      element.addEventListener("click", (event) => { event.stopPropagation(); if (!latest.current.draft) latest.current.onSelect(parcel.id); });
      return [new loaded.library.Marker({ element, anchor: "bottom" }).setLngLat(parcel.pin.position).addTo(loaded.map)];
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [loaded, parcels, selectedId]);

  useEffect(() => {
    if (!loaded) return;
    const all = { id: "", label: allLand, points: villages.flatMap((village) => village.points) };
    const markers = (villages.length ? [all, ...villages] : []).map(({ id, label, points }) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = `land-village${id ? "" : " all"}`;
      element.textContent = label;
      const bounds = points.reduce((box, point) => box.extend(point), new loaded.library.LngLatBounds(points[0], points[0]));
      element.addEventListener("click", (event) => { event.stopPropagation(); loaded.map.fitBounds(bounds, { padding: 60, maxZoom: 16.5, duration: 2500 }); });
      return new loaded.library.Marker({ element, anchor: "bottom" }).setLngLat(bounds.getCenter()).addTo(loaded.map);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [loaded, villages, allLand]);

  useEffect(() => {
    if (!loaded) return;
    const markers = photos.map(({ id, label, thumb, position }) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "land-photo-pin";
      element.setAttribute("aria-label", label);
      element.title = label;
      if (thumb) element.style.backgroundImage = `url("${thumb}")`;
      element.addEventListener("click", (event) => { if (latest.current.placing || latest.current.draft) return; event.stopPropagation(); latest.current.onPhoto(id); });
      return new loaded.library.Marker({ element, anchor: "bottom" }).setLngLat(position).addTo(loaded.map);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [loaded, photos]);

  useEffect(() => {
    if (!loaded || !draft) return;
    const markers = draft.map((corner, index) => {
      const marker = new loaded.library.Marker({ element: handleElement(String(index + 1), "corner"), draggable: true }).setLngLat(corner).addTo(loaded.map);
      marker.on("dragend", () => {
        const { lng, lat } = marker.getLngLat();
        latest.current.onDraft((latest.current.draft ?? []).map((old, position): Position => (position === index ? [lng, lat] : old)));
      });
      return marker;
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [loaded, draft]);

  const overlayUrl = overlay?.url;
  useEffect(() => {
    const corners = latest.current.overlay?.corners;
    if (!loaded || !overlayUrl || !corners) return;
    const { map } = loaded;
    map.addSource("overlay", { type: "image", url: overlayUrl, coordinates: corners as Quad });
    map.addLayer({ id: "overlay", type: "raster", source: "overlay", paint: { "raster-fade-duration": 0 } }, "shape-fill");
    return () => { if (!map.style) return; map.removeLayer("overlay"); map.removeSource("overlay"); };
  }, [loaded, overlayUrl]);

  const overlayCorners = overlay?.corners;
  const overlayMoving = overlay?.moving;
  const overlayOpacity = overlay?.opacity;
  useEffect(() => {
    if (!loaded || !overlayUrl || overlayOpacity === undefined) return;
    loaded.map.setPaintProperty("overlay", "raster-opacity", overlayOpacity);
  }, [loaded, overlayUrl, overlayOpacity]);
  useEffect(() => {
    if (!loaded || !overlayUrl || !overlayCorners) return;
    const source = loaded.map.getSource<ImageSource>("overlay");
    source?.setCoordinates(overlayCorners as Quad);
    if (!overlayMoving) return;
    const current = [...overlayCorners];
    const markers = overlayCorners.map((corner, index) => {
      const marker = new loaded.library.Marker({ element: handleElement("✥", "sheet"), draggable: true }).setLngLat(corner).addTo(loaded.map);
      marker.on("drag", () => { const { lng, lat } = marker.getLngLat(); current[index] = [lng, lat]; source?.setCoordinates(current as Quad); });
      marker.on("dragend", () => latest.current.onOverlayCorners([...current]));
      return marker;
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [loaded, overlayUrl, overlayCorners, overlayMoving]);

  useEffect(() => {
    if (!loaded || !focus?.points.length) return;
    const bounds = focus.points.reduce((box, point) => box.extend(point), new loaded.library.LngLatBounds(focus.points[0], focus.points[0]));
    loaded.map.fitBounds(bounds, { padding: 70, maxZoom: 17.8, duration: loaded.map.getCenter().distanceTo(bounds.getCenter()) > 250 ? 3000 : 900 });
  }, [loaded, focus]);

  if (failed) return (
    <>
      <FlatMap {...props} />
      <p className="land-muted" role="status">{t.mapUnavailable} <button type="button" className="chip" onClick={() => { setFailed(""); setAttempt((old) => old + 1); }}>{t.mapRetry}</button> <small>({failed})</small></p>
    </>
  );
  return (
    <div className="land-map">
      <div ref={container} className={`land-canvas${draft || placing ? " drawing" : ""}${distance}`} role="region" aria-label={t.mapLabel} />
      <div className="land-map-buttons">
        {home && <button type="button" onClick={() => loaded?.map.flyTo({ center: home.position, zoom: 17.8, pitch: 0, bearing: 0, duration: 2500 })}>⌂ {t.homeGo}</button>}
        <button type="button" onClick={() => loaded?.map.flyTo({ center: INDIA, zoom: 2.2, pitch: 0, bearing: 0, duration: 3500 })}>{t.above}</button>
        {villages.length > 0 && <button type="button" onClick={() => { const points = villages.flatMap((village) => village.points); loaded?.map.fitBounds(points.reduce((box, point) => box.extend(point), new loaded.library.LngLatBounds(points[0], points[0])), { padding: 50, maxZoom: 16, duration: 3000 }); }}>{t.allVillages}</button>}
      </div>
      {tilesFailed && <p className="land-map-warning" role="status">{t.tilesUnavailable}</p>}
    </div>
  );
}
