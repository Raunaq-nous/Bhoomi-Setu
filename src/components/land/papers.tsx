"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import type { LandPack, LandSource } from "@/land/pack";
import { bundleDocuments, formatSize, sortFiles, sourcesForParcel, type AddResult, type LandDocument, type NewDocument } from "@/land/documents";
import { loadDocumentFile, loadDocuments, removeDocument, storeDocument, updateDocument } from "@/land/storage";
import type { LandCopy } from "@/land/copy";
import { pdfText, PaperViewer } from "@/components/land/paper-viewer";

type Papers = {
  documents: LandDocument[];
  busy: string;
  report: string[];
  add: (files: File[], parcelId?: string) => Promise<void>;
  open: (item: LandDocument, link?: string) => void;
  change: (item: LandDocument) => void;
  remove: (item: LandDocument) => void;
  bundle: () => Promise<void>;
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

/** Holds the papers kept on this device. For the invented example they last only until the page is closed. */
export function PapersProvider({ pack, today, t, incoming, children }: { pack: LandPack; today: string; t: LandCopy; incoming: File | null; children: ReactNode }) {
  const [documents, setDocuments] = useState<LandDocument[]>([]);
  const [ready, setReady] = useState(pack.invented);
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState<string[]>([]);
  const [viewing, setViewing] = useState<{ item: LandDocument; file: Blob; link?: string } | null>(null);
  const loose = useRef(new Map<string, Blob>());

  useEffect(() => {
    if (pack.invented) return;
    let current = true;
    loadDocuments().then((stored) => { if (current) setDocuments(stored); }).catch(() => undefined).finally(() => { if (current) setReady(true); });
    return () => { current = false; };
  }, [pack.invented]);

  const load = useCallback((id: string) => (pack.invented ? Promise.resolve(loose.current.get(id)) : loadDocumentFile(id)), [pack.invented]);

  const value = useMemo<Papers>(() => {
    const keep = async (item: NewDocument) => { if (pack.invented) loose.current.set(item.entry.id, item.file); else await storeDocument(item); };
    const summary = (result: AddResult, saved: number) => [
      `${t.papersAdded}: ${saved}.`,
      ...(result.already ? [`${t.papersAlready}: ${result.already}.`] : []),
      ...(result.copies ? [`${t.papersCopies}: ${result.copies}.`] : []),
      ...(result.unlisted.length ? [`${t.papersUnlisted}: ${result.unlisted.length}. ${result.unlisted.slice(0, 12).join(", ")}${result.unlisted.length > 12 ? "…" : ""}`] : []),
      ...(result.failed.length ? [`${t.papersFailed}: ${result.failed.join(", ")}`] : []),
    ];
    return {
      documents, busy, report,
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
      open: (item, link) => { load(item.id).then((file) => { if (file) setViewing({ item, file, link }); else setReport([t.paperGone]); }).catch(() => setReport([t.paperGone])); },
      change: (item) => {
        const save = () => setDocuments((old) => old.map((other) => (other.id === item.id ? item : other)));
        if (pack.invented) save(); else updateDocument(item).then(save).catch(() => setReport([t.papersFull]));
      },
      remove: (item) => {
        if (!window.confirm(t.paperDeleteAsk)) return;
        const drop = () => { setDocuments((old) => old.filter((other) => other.id !== item.id)); setViewing(null); };
        if (pack.invented) { loose.current.delete(item.id); drop(); } else removeDocument(item.id).then(drop).catch(() => undefined);
      },
      bundle: async () => {
        setBusy(t.papersPacking);
        try { saveBlob(`my-land-${today}.zip`, await bundleDocuments(documents, load, pack)); } catch { setReport([t.papersPackFailed]); }
        setBusy("");
      },
    };
  }, [documents, busy, report, pack, today, t, load]);

  // A ZIP opened as the land file can carry papers too.
  const taken = useRef<File | null>(null);
  useEffect(() => { if (ready && incoming && taken.current !== incoming) { taken.current = incoming; void value.add([incoming]); } }, [ready, incoming, value]);

  return (
    <PapersContext.Provider value={value}>
      {children}
      {viewing && <PaperViewer key={viewing.item.id} {...viewing} t={t} onClose={() => setViewing(null)} />}
    </PapersContext.Provider>
  );
}

/** One paper: opens the copy kept here, or the link when there is no copy. */
export function PaperLink({ source, t }: { source: LandSource; t: LandCopy }) {
  const { documents, open } = usePapers();
  const kept = documents.filter((item) => item.sourceIds.includes(source.id));
  if (kept.length === 1) return <button type="button" className="land-paper" title={t.openPaper} onClick={() => open(kept[0], source.url)}>{source.title}</button>;
  if (kept.length) return <span>{source.title} {kept.map((item, index) => <button key={item.id} type="button" className="land-paper" title={item.name} aria-label={`${source.title}, ${item.name}`} onClick={() => open(item, source.url)}>{index + 1}</button>)}</span>;
  return source.url ? <a href={source.url} target="_blank" rel="noreferrer" title={t.openPaper}>{source.title}</a> : <span>{source.title}</span>;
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
  const own = documents.filter((item) => item.sourceIds.length === 0);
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
  const own = documents.filter((item) => item.parcelIds.includes(parcel.id) && !item.sourceIds.some((id) => sources.some((source) => source.id === id)));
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
