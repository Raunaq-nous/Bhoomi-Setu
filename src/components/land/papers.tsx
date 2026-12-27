"use client";

import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import type { LandPack, LandSource, Position } from "@/land/pack";
import { bundleDocuments, formatSize, sortFiles, sourcesForParcel, typeOf, type AddResult, type LandDocument, type NewDocument } from "@/land/documents";
import type { LandStore } from "@/land/storage";
import { localMinute, plotAt, readPhotoDetails } from "@/land/photos";
import type { LandCopy } from "@/land/copy";
import { pdfText, PaperViewer } from "@/components/land/paper-viewer";

type Papers = {
  documents: LandDocument[];
  busy: string;
  report: string[];
  add: (files: File[], parcelId?: string) => Promise<void>;
  /** `camera` means the photo was taken just now, so the phone can say where. */
  addPhotos: (files: File[], parcelId?: string, camera?: boolean) => Promise<void>;
  open: (item: LandDocument, link?: string) => void;
  change: (item: LandDocument) => void;
  remove: (item: LandDocument) => void;
  bundle: () => Promise<void>;
  load: (id: string) => Promise<Blob | undefined>;
};
const PapersContext = createContext<Papers | null>(null);
export const usePapers = () => useContext(PapersContext)!;

export const saveBlob = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

/** A picture about 240 pixels wide. Browsers that cannot read the format give none. */
async function smallCopy(file: Blob): Promise<string | undefined> {
  try {
    const picture = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 240 / Math.max(picture.width, picture.height));
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    return canvas.toDataURL("image/jpeg", 0.7);
  } catch { return undefined; }
}

const standing = () => new Promise<GeolocationCoordinates | undefined>((resolve) => {
  if (!navigator.geolocation) resolve(undefined);
  else navigator.geolocation.getCurrentPosition(({ coords }) => resolve(coords), () => resolve(undefined), { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 });
});

/** Holds the papers kept on this device. For the invented example they last only until the page is closed. */
export function PapersProvider({ pack, store, today, t, incoming, revision, onChanged, fetchMissing, children }: { pack: LandPack; store: LandStore; today: string; t: LandCopy; incoming: File | null; /** Goes up when a sync has changed the stored papers. */ revision: number; onChanged: () => void; fetchMissing: (id: string) => Promise<Blob | undefined>; children: ReactNode }) {
  const [documents, setDocuments] = useState<LandDocument[]>([]);
  const [ready, setReady] = useState(pack.invented);
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState<string[]>([]);
  const [viewing, setViewing] = useState<{ item: LandDocument; file: Blob; link?: string } | null>(null);
  const loose = useRef(new Map<string, Blob>());

  useEffect(() => {
    if (pack.invented) return;
    let current = true;
    store.loadDocuments().then((stored) => { if (current) setDocuments(stored); }).catch(() => undefined).finally(() => { if (current) setReady(true); });
    return () => { current = false; };
  }, [pack.invented, revision, store]);

  const load = useCallback(async (id: string) => (pack.invented ? loose.current.get(id) : (await store.loadDocumentFile(id)) ?? fetchMissing(id)), [pack.invented, fetchMissing, store]);

  const value = useMemo<Papers>(() => {
    const keep = async (item: NewDocument) => { if (pack.invented) loose.current.set(item.entry.id, item.file); else { await store.storeDocument(item); onChanged(); } };
    const summary = (result: AddResult, saved: number) => [
      `${t.papersAdded}: ${saved}.`,
      ...(result.already ? [`${t.papersAlready}: ${result.already}.`] : []),
      ...(result.copies ? [`${t.papersCopies}: ${result.copies}.`] : []),
      ...(result.unlisted.length ? [`${t.papersUnlisted}: ${result.unlisted.length}. ${result.unlisted.slice(0, 12).join(", ")}${result.unlisted.length > 12 ? "…" : ""}`] : []),
      ...(result.failed.length ? [`${t.papersFailed}: ${result.failed.join(", ")}`] : []),
    ];
    return {
      documents, busy, report, load,
      add: async (files, parcelId) => {
        if (!files.length) return;
        setReport([]);
        setBusy(t.papersReading);
        // One chosen file at a time, so that a full disk loses only the file being saved.
        const total: AddResult = { added: 0, already: 0, copies: 0, unlisted: [], failed: [] };
        let held = documents;
        let saved = 0;
        try {
          for (const file of files) {
            const result = await sortFiles([file], pack, held, today, parcelId, async (item) => { if (!item.entry.sourceIds.length && item.entry.type === "application/pdf") item.entry.text = await pdfText(item.file); await keep(item); held = [...held, item.entry]; saved += 1; setDocuments(held); }, (done, all) => setBusy(`${t.papersReading} ${done}/${all}`));
            total.already += result.already; total.copies += result.copies; total.unlisted.push(...result.unlisted); total.failed.push(...result.failed);
          }
          setReport(summary(total, saved));
        } catch {
          setReport([...summary(total, saved), t.papersFull]);
        }
        setBusy("");
        void navigator.storage?.persist?.().catch(() => undefined);
      },
      addPhotos: async (files, parcelId, camera) => {
        if (!files.length) return;
        setReport([]);
        setBusy(t.papersReading);
        let held = documents;
        let saved = 0;
        let already = 0;
        const placed = new Set<string>();
        const failed: string[] = [];
        try {
          for (const file of files) {
            if (!typeOf(file.name, file.type).startsWith("image/")) { failed.push(file.name); continue; }
            if (!camera && held.some((item) => item.photo && item.name === file.name && item.size === file.size)) { already += 1; continue; }
            const found = readPhotoDetails(await file.arrayBuffer());
            const takenOn = found.takenOn ?? (camera ? localMinute(new Date()) : undefined);
            const plot = parcelId ?? (found.position && plotAt(pack, found.position));
            const entry: LandDocument = {
              id: crypto.randomUUID(), name: camera ? `photo-${takenOn!.replace(/\D+/g, "-")}.${file.name.split(".").at(-1) || "jpg"}` : file.name, type: typeOf(file.name, file.type), size: file.size, addedOn: today,
              sourceIds: [], parcelIds: plot ? [plot] : [], photo: { ...found, takenOn, ...(found.position ? { placedBy: "photo" as const } : {}), thumb: await smallCopy(file) },
            };
            await keep({ entry, file });
            held = [...held, entry];
            saved += 1;
            setDocuments(held);
            if (found.position) placed.add(entry.id);
            if (!camera || found.position) continue;
            // The photo is already safe. Only its place is still missing.
            setBusy(t.photoLocating);
            const coords = await standing();
            if (!coords) continue;
            const position: Position = [coords.longitude, coords.latitude];
            const guess = parcelId ?? (coords.accuracy <= 30 ? plotAt(pack, position) : undefined);
            const located: LandDocument = { ...entry, changedAt: Date.now(), parcelIds: guess ? [guess] : [], photo: { ...entry.photo, position, placedBy: "phone", accuracy: coords.accuracy } };
            if (!pack.invented) { await store.updateDocument(located); onChanged(); }
            held = held.map((item) => (item.id === entry.id ? located : item));
            setDocuments(held);
            placed.add(entry.id);
          }
          setReport([`${t.photosAdded}: ${saved}.`, ...(already ? [`${t.papersAlready}: ${already}.`] : []), ...(saved > placed.size ? [`${t.photosUnplaced}: ${saved - placed.size}.`] : []), ...(failed.length ? [`${t.papersFailed}: ${failed.join(", ")}`] : [])]);
        } catch {
          setReport([`${t.photosAdded}: ${saved}.`, t.papersFull]);
        }
        setBusy("");
        void navigator.storage?.persist?.().catch(() => undefined);
      },
      open: (item, link) => { setReport([]); setBusy(t.papersReading); load(item.id).finally(() => setBusy("")).then((file) => { if (file) setViewing({ item, file, link }); else setReport([t.paperGone]); }).catch(() => setReport([t.paperGone])); },
      change: (edited) => {
        const item = { ...edited, changedAt: Date.now() };
        const save = () => setDocuments((old) => old.map((other) => (other.id === item.id ? item : other)));
        if (pack.invented) save(); else store.updateDocument(item).then(() => { save(); onChanged(); }).catch(() => setReport([t.papersFull]));
      },
      remove: (item) => {
        if (!window.confirm(t.paperDeleteAsk)) return;
        const drop = () => { setDocuments((old) => old.filter((other) => other.id !== item.id)); setViewing(null); };
        if (pack.invented) { loose.current.delete(item.id); drop(); } else store.removeDocument(item.id).then(() => { drop(); onChanged(); }).catch(() => undefined);
      },
      bundle: async () => {
        setBusy(t.papersPacking);
        try { saveBlob(`${pack.database ?? "my-land"}-${today}.zip`, await bundleDocuments(documents, load, pack)); } catch { setReport([t.papersPackFailed]); }
        setBusy("");
      },
    };
  }, [documents, busy, report, pack, today, t, load, onChanged, store]);

  // A ZIP opened as the land file can carry papers too.
  const taken = useRef<File | null>(null);
  useEffect(() => { if (ready && incoming && taken.current !== incoming) { taken.current = incoming; void value.add([incoming]); } }, [ready, incoming, value]);

  // A single page can lead to the whole document it was taken from.
  const wholeId = viewing && pack.sources.find((source) => viewing.item.sourceIds.includes(source.id))?.partOf;
  const wholeSource = wholeId && pack.sources.find((source) => source.id === wholeId);
  const whole = wholeSource ? keptFor(documents, wholeSource)[0] : undefined;
  return (
    <PapersContext.Provider value={value}>
      {children}
      {viewing && <PaperViewer key={viewing.item.id} {...viewing} t={t} onWhole={whole ? () => value.open(whole, wholeSource ? wholeSource.url ?? wholeSource.web?.address : undefined) : undefined} onClose={() => setViewing((now) => (now === viewing ? null : now))} />}
    </PapersContext.Provider>
  );
}

/** The copies kept here for a paper, in the order in which the land file names them. */
export function keptFor(documents: LandDocument[], source: LandSource): LandDocument[] {
  const place = (item: LandDocument) => { const at = source.files.findIndex((file) => file.name === item.name); return at < 0 ? source.files.length : at; };
  return documents.filter((item) => item.sourceIds.includes(source.id)).sort((a, b) => place(a) - place(b));
}

/** One paper: opens the copy kept here, or the link when there is no copy. */
export function PaperLink({ source, t }: { source: LandSource; t: LandCopy }) {
  const { documents, open } = usePapers();
  const kept = keptFor(documents, source);
  const link = source.url ?? source.web?.address;
  if (kept.length === 1) return <button type="button" className="land-paper" title={t.openPaper} onClick={() => open(kept[0], link)}>{source.title}</button>;
  // Several copies: the title opens the first, and each of the others gets its own numbered link.
  if (kept.length) return <span>{kept.map((item, index) => <Fragment key={item.id}>{index > 0 && " "}<button type="button" className="land-paper" title={item.name} aria-label={`${source.title}, ${item.name}`} onClick={() => open(item, link)}>{index ? `(${index + 1})` : source.title}</button></Fragment>)}</span>;
  return link ? <a href={link} target="_blank" rel="noreferrer" title={t.openPaper}>{source.title}</a> : <span>{source.title}</span>;
}

const accept = "application/pdf,image/*,.zip,application/zip,.docx,.xlsx";

function AddButton({ label, className, kinds = accept, parcelId }: { label: string; className: string; kinds?: string; parcelId?: string }) {
  const { add, busy } = usePapers();
  const choose = (event: ChangeEvent<HTMLInputElement>) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; void add(files, parcelId); };
  return <label className={`${className} land-file`} aria-disabled={Boolean(busy)}>{label}<input type="file" multiple accept={kinds} disabled={Boolean(busy)} onChange={choose} /></label>;
}

export function Report() {
  const { busy, report } = usePapers();
  return <div role="status" className="land-report">{busy ? <p>{busy}</p> : report.map((line) => <p key={line}>{line}</p>)}</div>;
}

export function PapersPanel({ pack, t }: { pack: LandPack; t: LandCopy }) {
  const { documents, busy, bundle, open, change, remove } = usePapers();
  const wanted = pack.sources.filter((source) => source.files.length > 0 && source.reading !== "duplicate");
  const have = new Set(documents.flatMap((item) => item.sourceIds));
  const own = documents.filter((item) => item.sourceIds.length === 0 && !item.photo);
  return (
    <section className="land-keep">
      <h2>{t.keepTitle}</h2>
      <p><b>{wanted.filter((source) => have.has(source.id)).length} / {wanted.length}</b> {t.keepCount}{documents.length > 0 && ` · ${formatSize(documents.reduce((total, item) => total + item.size, 0))}`}</p>
      <p>{pack.invented ? t.keepExample : t.keepHelp}</p>
      <div className="land-actions">
        <AddButton label={t.addPapers} className="cta" />
        {documents.length > 0 && <button type="button" className="chip" disabled={Boolean(busy)} onClick={() => void bundle()}>{t.savePapers}</button>}
      </div>
      <Report />
      {own.length > 0 && (
        <>
          <h3>{t.ownPapers}</h3>
          <ul className="land-papers">{own.map((item) => (
            <li key={item.id}>
              <button type="button" className="land-paper" onClick={() => open(item)}>{item.name}</button>
              <small>{formatSize(item.size)} · {item.addedOn}</small>
              <div className="land-actions">
                <select aria-label={`${t.belongsTo}: ${item.name}`} value={item.parcelIds[0] ?? ""} onChange={(event) => change({ ...item, parcelIds: event.target.value ? [event.target.value] : [] })}>
                  <option value="">{t.belongsTo}</option>
                  {pack.parcels.map((parcel) => <option key={parcel.id} value={parcel.id}>{pack.places.find((place) => place.id === parcel.placeId)?.name} {parcel.plot}</option>)}
                </select>
                <button type="button" className="chip" onClick={() => remove(item)}>{t.delete}</button>
              </div>
            </li>
          ))}</ul>
        </>
      )}
    </section>
  );
}

export function ParcelPapers({ pack, parcel, t }: { pack: LandPack; parcel: LandPack["parcels"][number]; t: LandCopy }) {
  const { documents, open, remove } = usePapers();
  const sources = sourcesForParcel(pack, parcel).flatMap((id) => pack.sources.find((source) => source.id === id) ?? []);
  const own = documents.filter((item) => !item.photo && item.parcelIds.includes(parcel.id) && !item.sourceIds.some((id) => sources.some((source) => source.id === id)));
  return (
    <section className="land-section">
      <h3>{t.plotPapers}</h3>
      <ul className="land-papers">
        {sources.map((source) => <li key={source.id}><PaperLink source={source} t={t} /><small>{[source.kind, source.date, documents.some((item) => item.sourceIds.includes(source.id)) ? t.keptHere : source.url ? t.inDrive : ""].filter(Boolean).join(" · ")}</small></li>)}
        {own.map((item) => <li key={item.id}><button type="button" className="land-paper" onClick={() => open(item)}>{item.name}</button><small>{t.addedByYou} · {item.addedOn}</small><button type="button" className="chip" onClick={() => remove(item)} aria-label={`${t.delete}: ${item.name}`}>{t.delete}</button></li>)}
      </ul>
      <div className="land-actions"><AddButton label={t.addToPlot} className="chip" kinds="application/pdf,image/*,.docx,.xlsx" parcelId={parcel.id} /></div>
      <Report />
    </section>
  );
}
