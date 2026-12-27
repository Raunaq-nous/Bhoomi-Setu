"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useLocale } from "@/components/locale-context";
import { landCopy } from "@/land/copy";
import { examplePack } from "@/land/example-pack";
import { readWaybackReleases, WAYBACK_CONFIG_URL, type ImageryRelease } from "@/land/imagery";
import { centreOf, googleSatelliteUrl, googleWayUrl, readKmlPolygons, sidesCross, toKml, wayTo } from "@/land/measure";
import { parcelStatuses, readLandPack, type LandPack, type LandShape, type ParcelStatus, type Position } from "@/land/pack";
import { filterParcels, recordOn } from "@/land/records";
import { landStore, loadBases, loadCurrentBase, MAIN, noteBase, forgetBase, storeCurrentBase, type Base, type LandStore } from "@/land/storage";
import { packInZip, isZip } from "@/land/documents";
import { carryOver } from "@/land/ask";
import { divisionsOf, highlightFeatures, neighbourFeatures, pieceFeatures, linesOf, pointsOf, ringsOn, sheetFeatures, type MapKind } from "@/land/highlights";
import { AskTab, type MapTarget } from "@/components/land/ask-tab";
import { PapersProvider, Report, usePapers } from "@/components/land/papers";
import { DriveBar, useDriveSync } from "@/components/land/drive-sync";
import { SitePhotos } from "@/components/land/site-photos";
import { photosOf, plotAt } from "@/land/photos";
import { Divided } from "@/components/land/divided";
import { TraceTab } from "@/components/land/trace-tab";
import { hasProof, ProofTab } from "@/components/land/proof-tab";
import { PlotsToScale } from "@/components/land/plots-to-scale";
import { LandMap } from "@/components/land/land-map";
import { dueCount, Measurement, ParcelDetail } from "@/components/land/parcel-detail";
import { CasesTab, FindingsTab, HistoryTab, PapersTab } from "@/components/land/land-tabs";

type Tab = "map" | "trace" | "proof" | "ask" | "cases" | "findings" | "history" | "papers";
type Draft = { corners: Position[]; parcelId?: string; shapeId?: string; walked: boolean };
type Overlay = { name: string; image: Blob; url: string; corners: Position[]; opacity: number; moving: boolean };

/** The user's own calendar day, not the UTC one. */
const localDay = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };

const download = (name: string, contents: string, type: string) => {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

function FileButton({ label, accept, className = "chip", onFile }: { label: string; accept: string; className?: string; onFile: (file: File) => void }) {
  const choose = (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) onFile(file); };
  return <label className={`${className} land-file`}>{label}<input type="file" accept={accept} onChange={choose} /></label>;
}

export function LandHome() {
  const { locale } = useLocale();
  const t = landCopy[locale];
  const [pack, setPack] = useState<LandPack | null>(null);
  const [base, setBase] = useState(MAIN);
  const [bases, setBases] = useState<Base[]>([]);
  const [opening, setOpening] = useState(true);
  const [problem, setProblem] = useState<{ text: string; list: string[] } | null>(null);
  const [incoming, setIncoming] = useState<File | null>(null);
  /** A file whose database is already here waits for the person to say what should happen. */
  const [choice, setChoice] = useState<{ pack: LandPack; base: Base; file: File | null } | null>(null);
  const visible = bases.filter((item) => !item.hidden);
  const store = landStore(base);

  /** Shows a stored database: the one asked for, or the last one open, or any other that is here. */
  const show = useCallback(async (wanted?: string) => {
    const here = await loadBases();
    setBases(here);
    const first = wanted ?? (await loadCurrentBase());
    for (const { id } of here.filter((item) => !item.hidden).sort((a, b) => Number(b.id === first) - Number(a.id === first))) {
      const result = readLandPack((await landStore(id).loadPack()) ?? "");
      if (!result.ok) continue;
      setBase(id);
      setPack(result.pack);
      await storeCurrentBase(id);
      return;
    }
    setPack(null);
  }, []);

  useEffect(() => { void Promise.resolve().then(() => show()).catch(() => undefined).finally(() => setOpening(false)); }, [show]);

  // Papers and records from another device. The invented example is never sent or replaced.
  const now = useRef({ pack, base });
  useEffect(() => { now.current = { pack, base }; });
  const reload = useCallback((changed: string) => {
    if (now.current.pack?.invented || (now.current.pack && now.current.base !== changed)) void loadBases().then(setBases).catch(() => undefined);
    else void show(now.current.pack ? changed : undefined).catch(() => undefined);
  }, [show]);
  const sync = useDriveSync(t, reload);
  const { change: schedule, fetchPaper } = sync;
  const fetchMissing = useCallback((id: string) => fetchPaper(base, id), [fetchPaper, base]);

  const keep = (next: LandPack) => {
    setPack(next);
    if (!next.invented) store.storePack(JSON.stringify(next)).then(schedule).catch(() => setProblem({ text: t.storageFailed, list: [] }));
  };

  /** Saves a land file as a database of its own and shows it. */
  const place = async (id: string, next: LandPack, file: File | null) => {
    setChoice(null);
    setProblem(null);
    try {
      await landStore(id).storePack(JSON.stringify(next));
      await noteBase({ id, title: next.title });
      await storeCurrentBase(id);
      setBases(await loadBases());
      schedule();
    } catch { setProblem({ text: t.storageFailed, list: [] }); }
    setBase(id);
    setPack(next);
    setIncoming(file);
    // Ask the browser not to clear this file when the phone runs low on space.
    void navigator.storage?.persist?.().catch(() => undefined);
  };
  const addBeside = async ({ pack: next, base: old, file }: NonNullable<typeof choice>) => {
    let number = 2;
    while (bases.some((item) => item.id === `${old.id}-${number}`)) number += 1;
    const title = bases.some((item) => item.title === next.title) ? `${next.title} (${number})` : next.title;
    await place(`${old.id}-${number}`, { ...next, title, database: `${old.id}-${number}` }, file);
  };
  const update = async ({ pack: next, base: old, file }: NonNullable<typeof choice>) => {
    const before = readLandPack((await landStore(old.id).loadPack().catch(() => undefined)) ?? "");
    await place(old.id, before.ok ? carryOver(before.pack, next) : next, file);
  };

  const openFile = async (file: File) => {
    setChoice(null);
    const zip = isZip(file);
    const contents = zip ? await packInZip(file).catch(() => undefined) : await file.text();
    if (zip && contents === undefined && pack) { setProblem(null); setIncoming(file); return; }
    const result = readLandPack(contents ?? "");
    if (!result.ok) { setProblem({ text: result.reason === "not-json" ? (zip ? t.zipNoRecords : t.notJson) : result.reason === "aadhaar" ? t.aadhaar : t.invalid, list: result.problems }); return; }
    setProblem(null);
    // A saved copy of the example opens as the example and is not kept.
    if (result.pack.invented) { setPack(result.pack); setIncoming(zip ? file : null); return; }
    const id = result.pack.database ?? MAIN;
    const known = visible.find((item) => item.id === id);
    if (known) setChoice({ pack: result.pack, base: known, file: zip ? file : null });
    else await place(id, result.pack, zip ? file : null);
  };

  const remove = async () => {
    setProblem(null);
    setIncoming(null);
    if (!pack?.invented) {
      if (!window.confirm(base === MAIN ? t.removeAsk : t.removeBaseAsk)) return;
      if (base === MAIN) {
        // Disconnected first, or the next sync would bring everything straight back.
        await sync.disconnect();
        await store.clear().catch(() => undefined);
        await forgetBase(MAIN).catch(() => undefined);
      } else {
        await noteBase({ id: base, title: pack?.title ?? base, hidden: true }).catch(() => undefined);
        await store.clear().catch(() => undefined);
      }
    }
    await show().catch(() => setPack(null));
  };

  const warning = problem && <div className="tile land-problem" role="alert"><p>{problem.text}</p>{problem.list.length > 0 && <ul>{problem.list.map((item) => <li key={item}>{item}</li>)}</ul>}</div>;

  const asked = choice && (
    <div className="tile land-choice" role="alertdialog" aria-label={t.bases}>
      <p><b>{choice.base.title}</b> {t.baseAsk}</p>
      <div className="land-actions">
        <button type="button" className="cta" onClick={() => void addBeside(choice)}>{t.baseAdd}</button>
        <button type="button" className="chip" onClick={() => void update(choice)}>{t.baseReplace}</button>
        <button type="button" className="chip" onClick={() => setChoice(null)}>{t.cancel}</button>
      </div>
      <p className="land-muted">{t.baseHelp}</p>
    </div>
  );

  if (opening) return <section className="land"><p role="status">{t.loading}</p></section>;
  if (!pack) {
    return (
      <section className="land">
        <div className="tile land-start">
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
          <div className="land-actions">
            <FileButton label={t.open} accept=".json,application/json,.zip,application/zip" className="cta" onFile={(file) => void openFile(file)} />
            <button type="button" className="chip" onClick={() => { setProblem(null); setPack(examplePack); }}>{t.example}</button>
          </div>
          {warning}
          <DriveBar sync={sync} t={t} locale={locale} />
          {sync.state === "connected" && !sync.busy && sync.matched > 0 && <p>{t.driveEmpty}</p>}
          <p className="land-muted">{t.privacy}</p>
          <p className="land-muted">{t.mapPrivacy}</p>
        </div>
      </section>
    );
  }
  return (
    <section className="land">
      <header className="land-head">
        <div>
          <h1>{pack.title}</h1>
          <p className="land-muted">{pack.invented ? t.exampleNotice : `${t.prepared} ${pack.preparedOn}. ${t.yours}`} {t.notLegal}</p>
        </div>
        <div className="land-actions">
          <button type="button" className="chip" onClick={() => download(`${pack.database ?? "my-land"}-${localDay()}.landpack.json`, JSON.stringify(pack), "application/json")}>{t.save}</button>
          <FileButton label={t.addBase} accept=".json,application/json,.zip,application/zip" onFile={(file) => void openFile(file)} />
          <button type="button" className="chip" disabled={sync.busy} onClick={() => void remove()}>{pack.invented ? t.closeExample : t.remove}</button>
        </div>
      </header>
      {visible.length > 1 && !pack.invented && (
        <div className="tile land-base"><label>{t.bases} <select value={base} onChange={(event) => { setIncoming(null); setChoice(null); void show(event.target.value).catch(() => undefined); }}>{visible.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label></div>
      )}
      {asked}
      {warning}
      {!pack.invented && <div className="tile"><DriveBar sync={sync} t={t} locale={locale} /></div>}
      <PapersProvider key={pack.invented ? "example" : base} pack={pack} store={store} today={localDay()} t={t} incoming={incoming} revision={sync.revision} onChanged={schedule} fetchMissing={fetchMissing}>
        {incoming && <Report />}
        <LandWorkspace key={`${base}|${pack.title}|${pack.preparedOn}`} pack={pack} store={store} onChange={keep} />
      </PapersProvider>
    </section>
  );
}

function LandWorkspace({ pack, store, onChange }: { pack: LandPack; store: LandStore; onChange: (pack: LandPack) => void }) {
  const { locale } = useLocale();
  const t = landCopy[locale];
  const today = localDay();
  const [tab, setTab] = useState<Tab>("map");
  const [filter, setFilter] = useState<{ search: string; placeId: string; status: ParcelStatus | "" }>({ search: "", placeId: "", status: "" });
  const firstPlace = pack.places.find((place) => place.centre);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const surveys = new Set(pack.sheets.map((sheet) => sheet.survey));
  const canShow = (kind: MapKind) => kind === "satellite" || (kind === "both" ? surveys.size > 1 : surveys.has(kind));
  const [mapKind, setMapKind] = useState<MapKind>(surveys.has("revisional") ? "revisional" : "satellite");
  const [paper, setPaper] = useState(0);
  const [highlight, setHighlight] = useState(pack.highlights.length ? "all" : "");
  const [focus, setFocus] = useState<{ points: Position[]; key: number } | undefined>(() => {
    if (pack.home) return { points: [pack.home.position], key: 0 };
    const marked = linesOf(pack, "all").flatMap((line) => ringsOn(line, "revisional").flat());
    if (marked.length) return { points: marked, key: 0 };
    const placeId = pack.parcels.find((parcel) => parcel.pin)?.placeId;
    const points = pack.parcels.flatMap((parcel) => (parcel.pin && parcel.placeId === placeId ? [parcel.pin.position] : []));
    return points.length ? { points, key: 0 } : undefined;
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [walkNote, setWalkNote] = useState("");
  const { documents, open: openPaper, change: changePaper } = usePapers();
  const [placingId, setPlacingId] = useState("");
  const placing = documents.find((item) => item.id === placingId);
  const mapPhotos = useMemo(() => photosOf(documents).flatMap((item) => (item.photo!.position ? [{ id: item.id, label: `${t.photoOpen}: ${item.photo!.note ?? item.photo!.takenOn ?? item.name}`, thumb: item.photo!.thumb, position: item.photo!.position }] : [])), [documents, t]);
  const [releases, setReleases] = useState<ImageryRelease[] | null>(null);
  const [releaseIndex, setReleaseIndex] = useState<number | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [mapNote, setMapNote] = useState("");
  const view = useRef<Position[] | null>(null);
  const detail = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);

  const parcels = useMemo(() => filterParcels(pack, filter), [pack, filter]);
  const selected = pack.parcels.find((parcel) => parcel.id === selectedId);
  const lines = useMemo(() => linesOf(pack, highlight), [pack, highlight]);
  const divided = useMemo(() => (selected ? divisionsOf(pack, selected) : []), [pack, selected]);
  const highlights = useMemo(() => {
    const words = { oldShort: t.oldShort, newShort: t.newShort };
    const beside = selected ? neighbourFeatures(selected, pointsOf(pack, selected.id, mapKind), t) : [];
    // On both maps, a chosen plot is shown as the parts its old plot was divided into, in place of the usual colours there.
    const parts = mapKind === "both" ? pieceFeatures(pack, divided) : [];
    const covered = new Set([selectedId, ...parts.map((feature) => feature.properties?.parcelId)]);
    const rest = highlightFeatures(lines, mapKind, words, parts.length ? undefined : selectedId).features.filter((feature) => !parts.length || !covered.has(feature.properties?.parcelId));
    return { type: "FeatureCollection" as const, features: [...parts, ...beside, ...rest] };
  }, [lines, mapKind, selected, selectedId, divided, pack, t]);
  const sheet = useMemo(() => sheetFeatures(pack.sheets.filter((item) => mapKind === "both" || item.survey === mapKind), mapKind === "both"), [pack.sheets, mapKind]);
  const mapPins = useMemo(() => (highlight ? parcels.filter((parcel) => parcel.id === selectedId && !lines.some((line) => line.parcelId === parcel.id)) : parcels.filter((parcel) => parcel.status !== "neighbour" || filter.status === "neighbour" || parcel.id === selectedId)), [parcels, highlight, selectedId, lines, filter.status]);
  // One outline per plot is enough: the one from the survey on screen. With a highlight on, only the chosen plot keeps its own.
  const mapShapes = useMemo(() => pack.shapes.filter((shape) => !shape.survey || ((shape.survey.map ?? mapKind) === (mapKind === "cadastral" ? "cadastral" : "revisional") && (!highlight || shape.parcelId === selectedId)) || (!highlight && mapKind === "satellite") || (mapKind === "both" && shape.parcelId === selectedId)), [pack.shapes, mapKind, highlight, selectedId]);
  const villages = useMemo(() => pack.places.flatMap((place) => {
    const points = pack.parcels.flatMap((parcel) => (parcel.placeId === place.id && parcel.pin ? [parcel.pin.position] : []));
    const count = pack.parcels.filter((parcel) => parcel.placeId === place.id).length;
    return points.length || place.centre ? [{ id: place.id, label: `${locale === "hi" ? place.nameHi ?? place.name : place.name} · ${count}`, points: points.length ? points : [place.centre!] }] : [];
  }), [pack.places, pack.parcels, locale]);
  const allLand = `${pack.title} · ${pack.parcels.length}`;
  const drawnIds = useMemo(() => new Set(pack.shapes.filter((shape) => !shape.survey).map((shape) => shape.parcelId)), [pack.shapes]);
  const placeName = (id: string) => { const place = pack.places.find((item) => item.id === id); return place ? (locale === "hi" ? place.nameHi ?? place.name : place.name) : ""; };

  useEffect(() => {
    let current = true;
    fetch(WAYBACK_CONFIG_URL)
      .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
      .then((config: unknown) => { if (current) setReleases(readWaybackReleases(config)); })
      .catch(() => { if (current) setReleases([]); });
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (pack.invented) return;
    let current = true;
    store.loadOverlay().then((stored) => { if (current && stored) setOverlay({ ...stored, url: URL.createObjectURL(stored.image), moving: false }); }).catch(() => undefined);
    return () => { current = false; };
  }, [pack.invented, store]);
  const overlayUrl = overlay?.url;
  useEffect(() => () => { if (overlayUrl) URL.revokeObjectURL(overlayUrl); }, [overlayUrl]);

  /** Where to look for a plot on a given map: its outline there, then its printed number, then its pin. */
  const parcelPoints = (id: string, map: MapKind = mapKind) => pointsOf(pack, id, map);
  /** Every plot with a place, nearest to the house first, so that the land can be walked through in order. */
  const { home } = pack;
  const stops = useMemo(() => (home ? [...new Set(lines.length ? lines.map((line) => line.parcelId) : parcels.map((parcel) => parcel.id))].flatMap((id) => { const points = pointsOf(pack, id, mapKind); return points.length ? [{ id, at: centreOf(points), ...wayTo(home.position, centreOf(points)) }] : []; }).sort((a, b) => a.metres - b.metres) : []), [home, lines, parcels, pack, mapKind]);
  const stopIndex = stops.findIndex((stop) => stop.id === selectedId);
  const way = useMemo((): Position[] => { const points = home && selectedId ? pointsOf(pack, selectedId, mapKind) : []; return home && points.length ? [home.position, centreOf(points)] : []; }, [home, selectedId, pack, mapKind]);
  const there = way.length ? wayTo(way[0], way[1]) : undefined;
  const travel = (change: number) => { const next = stops[stopIndex < 0 ? 0 : (stopIndex + change + stops.length) % stops.length]; if (next) select(next.id); };
  const focusOn = (points: Position[]) => { if (points.length) setFocus((old) => ({ points, key: (old?.key ?? 0) + 1 })); };
  const select = (id: string, scroll = false) => {
    setSelectedId(id);
    setTab("map");
    const points = parcelPoints(id);
    const place = pack.places.find((item) => item.id === pack.parcels.find((parcel) => parcel.id === id)?.placeId);
    focusOn(points.length ? points : place?.centre ? [place.centre] : []);
    if (scroll && window.matchMedia("(max-width: 900px)").matches) setTimeout(showMap, 50);
  };

  const goTo = ({ parcelId, map, position, points }: MapTarget) => {
    setMapKind(map);
    setTab("map");
    if (parcelId) setSelectedId(parcelId);
    focusOn(points?.length ? points : position ? [position] : parcelId ? parcelPoints(parcelId, map) : []);
    setTimeout(showMap, 50);
  };
  const placePhoto = (id: string) => {
    setPlacingId(id);
    if (!id) return;
    const at = documents.find((item) => item.id === id)?.photo?.position;
    focusOn(at ? [at] : selectedId ? parcelPoints(selectedId) : []);
    showMap();
  };
  const showPhoto = (position: Position) => { focusOn([position]); showMap(); };
  const chooseHighlight = (id: string) => { setHighlight(id); setSelectedId(undefined); focusOn(linesOf(pack, id).flatMap((line) => ringsOn(line, mapKind).flat())); };
  const showMap = () => top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const beginDraw = (parcelId?: string, shape?: LandShape) => {
    setWalkNote("");
    setDraft({ corners: shape?.corners ?? [], parcelId, shapeId: shape?.id, walked: shape?.method === "walked" });
    showMap();
  };
  const shapeName = (parcelId?: string) => { const parcel = pack.parcels.find((item) => item.id === parcelId); return parcel ? `${pack.places.find((place) => place.id === parcel.placeId)!.name} ${parcel.plot}` : t.drawNew; };
  const saveDraft = () => {
    if (!draft || draft.corners.length < 3 || sidesCross(draft.corners)) return;
    const shape: LandShape = { id: draft.shapeId ?? crypto.randomUUID(), name: shapeName(draft.parcelId), corners: draft.corners, method: draft.walked ? "walked" : "drawn", savedAt: today, ...(draft.parcelId ? { parcelId: draft.parcelId } : {}) };
    onChange({ ...pack, shapes: [...pack.shapes.filter((item) => item.id !== shape.id), shape] });
    setDraft(null);
  };
  const deleteShape = (shape: LandShape) => { if (window.confirm(t.deleteAsk)) onChange({ ...pack, shapes: pack.shapes.filter((item) => item.id !== shape.id) }); };
  const addStandingPoint = () => {
    if (!navigator.geolocation) { setWalkNote(t.walkFailed); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const corner: Position = [coords.longitude, coords.latitude];
        setDraft((old) => old && { ...old, walked: true, corners: [...old.corners, corner] });
        focusOn([corner]);
        setWalkNote(`${t.walkAccuracy} ${Math.round(coords.accuracy)} ${t.metres}.`);
      },
      () => setWalkNote(t.walkFailed),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  };
  const importKml = async (file: File) => {
    const polygons = readKmlPolygons(await file.text());
    if (!polygons.length) { setMapNote(t.kmlEmpty); return; }
    setMapNote("");
    onChange({ ...pack, shapes: [...pack.shapes, ...polygons.map((corners): LandShape => ({ id: crypto.randomUUID(), name: selectedId ? shapeName(selectedId) : file.name.replace(/\.kml$/i, ""), corners, method: "imported", savedAt: today, ...(selectedId ? { parcelId: selectedId } : {}) }))] });
    focusOn(polygons.flat());
  };

  const keepOverlay = (next: Overlay) => {
    setOverlay(next);
    if (!pack.invented) store.storeOverlay({ name: next.name, image: next.image, corners: next.corners, opacity: next.opacity }).catch(() => setMapNote(t.storageFailed));
  };
  const addOverlay = async (file: File) => {
    const picture = await createImageBitmap(file).catch(() => null);
    if (!picture || !view.current) { setMapNote(t.mapUnavailable); return; }
    const [northWest, northEast, , southWest] = view.current;
    const ratio = picture.width / picture.height;
    picture.close();
    const [longitude, latitude] = centreOf(view.current);
    const shrink = Math.cos((latitude * Math.PI) / 180);
    const halfHeight = Math.min((northWest[1] - southWest[1]) * 0.35, ((northEast[0] - northWest[0]) * shrink * 0.35) / ratio);
    const halfWidth = (halfHeight * ratio) / shrink;
    keepOverlay({ name: file.name, image: file, url: URL.createObjectURL(file), opacity: 0.6, moving: true, corners: [[longitude - halfWidth, latitude + halfHeight], [longitude + halfWidth, latitude + halfHeight], [longitude + halfWidth, latitude - halfHeight], [longitude - halfWidth, latitude - halfHeight]] });
  };

  const release = releaseIndex === null ? undefined : releases?.[releaseIndex];
  const pictureDay = release?.date ?? today;
  const then = selected && recordOn(pack.events, selected.id, pictureDay);
  const step = (change: number) => { if (!releases?.length) return; const next = (releaseIndex ?? releases.length) + change; setReleaseIndex(next >= releases.length ? null : Math.max(0, next)); };
  const due = dueCount(pack, today);
  const openFindings = pack.findings.filter((item) => !item.settled).length;
  const counts: Partial<Record<Tab, number>> = { cases: due, findings: openFindings };
  const common = { pack, t, today, onParcel: (id: string) => select(id, true) };
  const loose = pack.shapes.filter((shape) => !shape.parcelId);

  return (
    <>
      <div className="land-tabs" role="group" aria-label={t.title}>
        {(["map", "trace", "proof", "ask", "cases", "findings", "history", "papers"] as const).filter((key) => key !== "proof" || hasProof(pack)).map((key) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{t.tabs[key]}{counts[key] ? <span className="land-count">{counts[key]}</span> : null}</button>)}
      </div>

      <div className="land-work" hidden={tab !== "map"}>
        <aside className="tile land-list">
          <input type="search" value={filter.search} onChange={(event) => setFilter({ ...filter, search: event.target.value })} placeholder={t.search} aria-label={t.search} />
          <div className="land-filters">
            <select aria-label={t.allPlaces} value={filter.placeId} onChange={(event) => setFilter({ ...filter, placeId: event.target.value })}><option value="">{t.allPlaces}</option>{pack.places.map((place) => <option key={place.id} value={place.id}>{placeName(place.id)}</option>)}</select>
            <select aria-label={t.allStatuses} value={filter.status} onChange={(event) => setFilter({ ...filter, status: event.target.value as ParcelStatus | "" })}><option value="">{t.allStatuses}</option>{parcelStatuses.map((status) => <option key={status} value={status}>{t.status[status]}</option>)}</select>
          </div>
          <p className="land-muted" role="status">{parcels.length ? `${parcels.length} ${t.plots}` : t.noPlots}</p>
          <ul>{parcels.map((parcel) => (
            <li key={parcel.id}><button type="button" aria-pressed={parcel.id === selectedId} onClick={() => select(parcel.id, true)}>
              <span><b>{parcel.plot}</b> <small>{placeName(parcel.placeId)}{parcel.localName ? ` · ${parcel.localName}` : ""}</small></span>
              <span className="land-marks">{parcel.pin && <i title={t.pinned} aria-label={t.pinned}>◎</i>}{drawnIds.has(parcel.id) && <i title={t.drawnMark} aria-label={t.drawnMark}>⬠</i>}<em className={`land-dot land-${parcel.status}`} title={t.status[parcel.status]} aria-label={t.status[parcel.status]} /></span>
            </button></li>
          ))}</ul>
        </aside>

        <div className="land-main" ref={top}>
          <div className="tile land-stage">
            <div className="land-map-kind">
              <div className="land-segment" role="group" aria-label={t.mapKind}>{(["revisional", "cadastral", "both", "satellite"] as const).map((kind) => <button key={kind} type="button" aria-pressed={mapKind === kind} disabled={!canShow(kind)} title={canShow(kind) ? undefined : t.noSheet} onClick={() => setMapKind(kind)}>{t.mapKinds[kind]}</button>)}</div>
              {pack.highlights.length > 0 && <label>{t.highlight} <select value={highlight} onChange={(event) => chooseHighlight(event.target.value)}><option value="">{t.highlightNone}</option><option value="all">{t.highlightAll}</option>{pack.highlights.map((group) => <option key={group.id} value={group.id}>{group.title}</option>)}</select></label>}
              {mapKind !== "satellite" && <label>{t.paperTint} <input type="range" min={0} max={1} step={0.05} value={paper} onChange={(event) => setPaper(Number(event.target.value))} /></label>}
            </div>
            {placing && <p className="land-place" role="status">{t.photoTap} <button type="button" className="chip" onClick={() => setPlacingId("")}>{t.cancel}</button></p>}
            <LandMap t={t} home={home} way={way} photos={mapPhotos} placing={Boolean(placing)} onPhoto={(id) => { const item = documents.find((other) => other.id === id); if (item) openPaper(item); }}
              onPlace={(position) => { if (placing) changePaper({ ...placing, parcelIds: placing.parcelIds.length ? placing.parcelIds : [plotAt(pack, position) ?? []].flat(), photo: { ...placing.photo, position, placedBy: "hand", accuracy: undefined } }); setPlacingId(""); }} parcels={mapPins} sheet={sheet} paper={mapKind === "satellite" ? 0 : paper} highlights={highlights} villages={villages} allLand={allLand} shapes={draft?.shapeId ? mapShapes.filter((shape) => shape.id !== draft.shapeId) : mapShapes} selectedId={selectedId} centre={firstPlace?.centre ?? [85.1376, 25.5941]} focus={focus} tiles={release?.tiles}
              draft={draft?.corners ?? null} overlay={overlay} onSelect={(id) => select(id)} onDraft={(corners) => setDraft((old) => old && { ...old, corners })}
              onOverlayCorners={(corners) => overlay && keepOverlay({ ...overlay, corners })} onView={(corners) => { view.current = corners; }} />
            <div className="land-travel">
              {selected && <p><b>{t.plot} {selected.plot}</b>{selected.localName ? ` · ${selected.localName}` : ""}{there && home && <small>{there.metres < 1000 ? `${Math.round(there.metres / 10) * 10} ${t.metres}` : `${(there.metres / 1000).toFixed(1)} ${t.km}`} {t.quarters[there.quarter]} {t.fromHome} ({home.name})</small>}</p>}
              <div className="land-actions">
                {stops.length > 0 && <><button type="button" className="chip" onClick={() => travel(-1)} disabled={stopIndex < 0}>‹ {t.nearer}</button><button type="button" className={stopIndex < 0 ? "cta" : "chip"} onClick={() => travel(1)}>{stopIndex < 0 ? t.travelStart : t.farther} ›</button>{stopIndex >= 0 && <span className="land-muted">{stopIndex + 1} / {stops.length}</span>}</>}
                {selected && <button type="button" className="chip" onClick={() => detail.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>{t.details} ↓</button>}
                {way.length > 0 && <a className="chip" href={googleWayUrl(way[0], way[1])} target="_blank" rel="noreferrer">{t.wayThere}</a>}
                <button type="button" className="chip" onClick={() => { if (view.current) window.open(googleSatelliteUrl(centreOf(view.current)), "_blank", "noopener"); }}>{t.sharper}</button>
              </div>
              {selected && !home && <p className="land-muted">{t.noHome}</p>}
            </div>
            <p className="land-muted">{t.mapReads[mapKind]}{mapKind === "both" && <> <i className="land-key old" /> {t.oldLines} <i className="land-key now" /> {t.addedLines}</>}</p>
            {selected && divided.length > 0 && <Divided pack={pack} divisions={divided} parcel={selected} t={t} shown={mapKind === "both"} onShow={(ring) => { setMapKind("both"); focusOn(ring); showMap(); }} onSelect={(id) => select(id)} />}
            {highlight && <><ul className="land-legend">{parcelStatuses.filter((status) => lines.some((line) => line.status === status)).map((status) => <li key={status}><em className={`land-dot land-${status}`} /> {t.status[status]} ({new Set(lines.filter((line) => line.status === status).map((line) => line.parcelId)).size})</li>)}</ul><p className="land-muted">{t.highlightHelp}</p></>}
            {mapKind !== "satellite" && <p className="land-muted">{t.sheetNote}</p>}
            <div className="land-time">
              <button type="button" className="chip" onClick={() => step(-1)} disabled={!releases?.length || releaseIndex === 0} aria-label={t.older}>‹</button>
              <label><span>{t.date}: <b>{release?.date ?? t.now}</b></span><input type="range" min={0} max={releases?.length ?? 0} value={releaseIndex ?? releases?.length ?? 0} disabled={!releases?.length} onChange={(event) => { const next = Number(event.target.value); setReleaseIndex(next === releases?.length ? null : next); }} /></label>
              <button type="button" className="chip" onClick={() => step(1)} disabled={releaseIndex === null} aria-label={t.newer}>›</button>
            </div>
            {selected && <p className="land-then"><b>{t.onThisDay} ({t.plot} {selected.plot}):</b> {then?.latest ? <>{then.holder && <>{t.holderThen}: {then.holder.name}. </>}{t.latestThen}: {then.latest.title} ({then.latest.date}).</> : t.nothingThen}</p>}
            <p className="land-muted">{releases?.length === 0 ? t.noDates : t.dateHelp} {t.pictureLimit}</p>
          </div>

          {draft ? (
            <div className="tile land-draft">
              <h2>{t.draw}</h2>
              <label>{t.drawFor} <select value={draft.parcelId ?? ""} onChange={(event) => setDraft({ ...draft, parcelId: event.target.value || undefined })}><option value="">{t.drawNew}</option>{pack.parcels.map((parcel) => <option key={parcel.id} value={parcel.id}>{placeName(parcel.placeId)} {parcel.plot}</option>)}</select></label>
              <p>{t.drawHelp} <b>{draft.corners.length}</b> {t.corners}.</p>
              <Measurement corners={draft.corners} katthaDismil={pack.katthaDismil} t={t} />
              {sidesCross(draft.corners) && <p className="land-over" role="alert">{t.cross}</p>}
              {walkNote && <p role="status">{walkNote}</p>}
              <div className="land-actions">
                <button type="button" className="cta" disabled={draft.corners.length < 3 || sidesCross(draft.corners)} onClick={saveDraft}>{t.saveShape}</button>
                <button type="button" className="chip" disabled={!draft.corners.length} onClick={() => setDraft({ ...draft, corners: draft.corners.slice(0, -1) })}>{t.undo}</button>
                <button type="button" className="chip" onClick={addStandingPoint}>{t.walk}</button>
                <button type="button" className="chip" onClick={() => setDraft(null)}>{t.cancel}</button>
              </div>
            </div>
          ) : (
            <div className="tile land-tools">
              <div className="land-actions">
                <button type="button" className="cta" onClick={() => beginDraw(selectedId)}>{t.draw}</button>
                <button type="button" className="chip" onClick={() => download("my-land.kml", toKml(pack, pack.shapes), "application/vnd.google-earth.kml+xml")}>{t.kmlAll}</button>
                <FileButton label={t.importKml} accept=".kml" onFile={(file) => void importKml(file)} />
                {!overlay && <FileButton label={t.overlay} accept="image/*" onFile={(file) => void addOverlay(file)} />}
              </div>
              {mapNote && <p role="status">{mapNote}</p>}
              {overlay && (
                <div className="land-overlay">
                  <p><b>{overlay.name}</b></p>
                  {overlay.moving && <p className="land-muted">{t.overlayHelp}</p>}
                  <label>{t.overlayOpacity} <input type="range" min={0.1} max={1} step={0.05} value={overlay.opacity} onChange={(event) => keepOverlay({ ...overlay, opacity: Number(event.target.value) })} /></label>
                  <div className="land-actions">
                    <button type="button" className="chip" onClick={() => setOverlay({ ...overlay, moving: !overlay.moving })}>{overlay.moving ? t.overlayDone : t.overlayMove}</button>
                    <button type="button" className="chip" onClick={() => { setOverlay(null); store.removeOverlay().catch(() => undefined); }}>{t.overlayRemove}</button>
                  </div>
                </div>
              )}
              {loose.map((shape) => (
                <div key={shape.id} className="land-shape">
                  <p><b>{shape.name}</b> <span className="land-muted">{shape.savedAt}</span></p>
                  <Measurement corners={shape.corners} katthaDismil={pack.katthaDismil} t={t} />
                  <div className="land-actions"><button type="button" className="chip" onClick={() => focusOn(shape.corners)}>{t.showOnMap}</button><button type="button" className="chip" onClick={() => beginDraw(undefined, shape)}>{t.edit}</button><button type="button" className="chip" onClick={() => deleteShape(shape)}>{t.delete}</button></div>
                </div>
              ))}
            </div>
          )}

          <div className="tile" ref={detail}>
            {selected
              ? <ParcelDetail pack={pack} parcel={selected} t={t} locale={locale} onHome={() => { const points = parcelPoints(selected.id); if (points.length) onChange({ ...pack, home: { name: selected.localName ?? `${t.plot} ${selected.plot}`, position: centreOf(points), chosen: true } }); showMap(); }} onFocus={() => { focusOn(parcelPoints(selected.id)); showMap(); }} onDraw={() => beginDraw(selected.id)} onEdit={(shape) => beginDraw(selected.id, shape)} onDelete={deleteShape} onKml={() => download(`plot-${selected.plot.replace(/\W+/g, "-")}.kml`, toKml(pack, pack.shapes, [selected.id]), "application/vnd.google-earth.kml+xml")} onTab={setTab} onMap={goTo} onChange={onChange} today={today} photos={<SitePhotos pack={pack} parcelId={selected.id} t={t} placingId={placingId} onPlace={placePhoto} onShow={showPhoto} />} />
              : <><p className="land-muted">{t.choose}</p><SitePhotos pack={pack} t={t} placingId={placingId} onPlace={placePhoto} onShow={showPhoto} /></>}
          </div>
          {lines.length > 0 && <PlotsToScale pack={pack} lines={lines} selectedId={selectedId} t={t} onSelect={(id) => { select(id); showMap(); }} />}
        </div>
      </div>

      {tab === "trace" && <TraceTab pack={pack} t={t} onParcel={(id) => select(id, true)} onMap={goTo} onTab={setTab} />}
      {tab === "proof" && <ProofTab pack={pack} t={t} />}
      {tab === "ask" && <AskTab pack={pack} t={t} today={today} onChange={onChange} onParcel={(id) => select(id, true)} onMap={goTo} />}
      {tab === "cases" && <CasesTab {...common} onCheck={(id, check) => onChange({ ...pack, cases: pack.cases.map((item) => (item.id === id ? { ...item, checks: [...item.checks, check] } : item)) })} />}
      {tab === "findings" && <FindingsTab {...common} onSettle={(id, note) => onChange({ ...pack, findings: pack.findings.map((item) => (item.id === id ? { ...item, settled: note ? { date: today, note } : undefined } : item)) })} />}
      {tab === "history" && <HistoryTab {...common} />}
      {tab === "papers" && <PapersTab {...common} />}
    </>
  );
}
