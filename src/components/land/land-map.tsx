"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, ImageSource, Map as MapLibreMap, Marker, RasterTileSource } from "maplibre-gl";
import { loadMapLibrary } from "@/lib/map-library";
import type { LandParcel, LandShape, Position } from "@/land/pack";
import { CURRENT_IMAGERY_TILES, IMAGERY_PROTOCOL, IMAGERY_CREDIT, loadImageryTile } from "@/land/imagery";
import { closeRing } from "@/land/measure";
import type { LandCopy } from "@/land/copy";

export type MapOverlay = { url: string; corners: Position[]; opacity: number; moving: boolean };
type Quad = [Position, Position, Position, Position];
type Library = typeof import("maplibre-gl");

type Props = {
  t: LandCopy;
  parcels: LandParcel[];
  shapes: LandShape[];
  selectedId?: string;
  centre: Position;
  focus?: { points: Position[]; key: number };
  tiles?: string;
  draft: Position[] | null;
  overlay: MapOverlay | null;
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

export function LandMap(props: Props) {
  const { t, parcels, shapes, selectedId, focus, tiles, draft, overlay, centre } = props;
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const start = useRef({ centre, focus });
  const [loaded, setLoaded] = useState<{ map: MapLibreMap; library: Library } | null>(null);
  const [failed, setFailed] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => { latest.current = props; });

  useEffect(() => {
    let disposed = false;
    let map: MapLibreMap | undefined;
    void (async () => {
      try {
        const library = await loadMapLibrary();
        if (disposed || !container.current) return;
        library.addProtocol(IMAGERY_PROTOCOL, async ({ url }, controller) => ({ data: await loadImageryTile(url, controller.signal) }));
        const instance = new library.Map({
          container: container.current,
          center: start.current.focus?.points[0] ?? start.current.centre,
          zoom: 15,
          maxZoom: 21,
          style: {
            version: 8,
            sources: {
              imagery: { type: "raster", tiles: [CURRENT_IMAGERY_TILES], tileSize: 256, maxzoom: 19, attribution: IMAGERY_CREDIT },
              shapes: { type: "geojson", data: collection([]) },
              draft: { type: "geojson", data: collection([]) },
            },
            layers: [
              { id: "ground", type: "background", paint: { "background-color": "#59604f" } },
              { id: "imagery", type: "raster", source: "imagery" },
              { id: "shape-fill", type: "fill", source: "shapes", paint: { "fill-color": ["case", ["get", "survey"], "#FFD75E", "#C9F31D"], "fill-opacity": ["case", ["get", "chosen"], 0.35, 0.15] } },
              { id: "shape-line", type: "line", source: "shapes", filter: ["!", ["get", "survey"]], paint: { "line-color": "#C9F31D", "line-width": ["case", ["get", "chosen"], 4, 2] } },
              { id: "survey-line", type: "line", source: "shapes", filter: ["get", "survey"], paint: { "line-color": "#FFD75E", "line-dasharray": [2, 1.2], "line-width": ["case", ["get", "chosen"], 4, 2] } },
              { id: "draft-fill", type: "fill", source: "draft", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#ffffff", "fill-opacity": 0.25 } },
              { id: "draft-line", type: "line", source: "draft", paint: { "line-color": "#ffffff", "line-width": 3 } },
            ],
          },
        });
        map = instance;
        instance.addControl(new library.NavigationControl({ visualizePitch: true }), "top-right");
        instance.addControl(new library.ScaleControl({ maxWidth: 120 }), "bottom-right");
        instance.on("click", (event) => {
          const { draft: corners, onDraft, onSelect } = latest.current;
          if (corners) { onDraft([...corners, [event.lngLat.lng, event.lngLat.lat]]); return; }
          const parcelId = instance.queryRenderedFeatures(event.point, { layers: ["shape-fill"] })[0]?.properties.parcelId;
          if (parcelId) onSelect(parcelId);
        });
        const reportView = () => {
          const bounds = instance.getBounds();
          latest.current.onView([bounds.getNorthWest(), bounds.getNorthEast(), bounds.getSouthEast(), bounds.getSouthWest()].map(({ lng, lat }): Position => [lng, lat]) as Quad);
        };
        instance.on("moveend", reportView);
        instance.on("error", (event) => {
          if ((event as { sourceId?: string }).sourceId === "imagery" && !/abort/i.test(event.error?.message ?? "")) setTilesFailed(true);
        });
        instance.on("data", (event) => { if ("sourceId" in event && event.sourceId === "imagery" && "tile" in event && event.tile) setTilesFailed(false); });
        instance.once("style.load", () => { if (!disposed) { reportView(); setLoaded({ map: instance, library }); } });
      } catch {
        if (!disposed) setFailed(true);
      }
    })();
    return () => { disposed = true; map?.remove(); };
  }, []);

  useEffect(() => { loaded?.map.getSource<RasterTileSource>("imagery")?.setTiles([tiles ?? CURRENT_IMAGERY_TILES]); }, [loaded, tiles]);
  useEffect(() => { loaded?.map.getSource<GeoJSONSource>("shapes")?.setData(shapeFeatures(shapes, selectedId)); }, [loaded, shapes, selectedId]);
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
    loaded.map.fitBounds(bounds, { padding: 70, maxZoom: 17.5, duration: 600 });
  }, [loaded, focus]);

  if (failed) return <div className="land-map-failed" role="status">{t.mapUnavailable}</div>;
  return (
    <div className="land-map">
      <div ref={container} className={`land-canvas${draft ? " drawing" : ""}`} role="region" aria-label={t.mapLabel} />
      {tilesFailed && <p className="land-map-warning" role="status">{t.tilesUnavailable}</p>}
    </div>
  );
}
