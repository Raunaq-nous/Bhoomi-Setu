"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { LandDocument } from "@/land/documents";
import type { LandCopy } from "@/land/copy";
import { saveBlob } from "@/components/land/papers";

/** Phones refuse canvases much larger than this. */
const MOST_PIXELS = 12_000_000;

async function openPdf(file: Blob) {
  const reader = await import("pdfjs-dist/legacy/build/pdf.mjs");
  reader.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  return reader.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: "/pdfjs/wasm/", cMapUrl: "/pdfjs/cmaps/", standardFontDataUrl: "/pdfjs/standard_fonts/" });
}

/** The words in a PDF's text layer. A scan has none, and comes back empty. */
export async function pdfText(file: Blob): Promise<string | undefined> {
  try {
    const task = await openPdf(file);
    const pdf = await task.promise;
    let words = "";
    for (let number = 1; number <= Math.min(pdf.numPages, 40) && words.length < 60_000; number += 1) {
      const content = await (await pdf.getPage(number)).getTextContent();
      words += `${content.items.map((item) => ("str" in item ? item.str : "")).join(" ")}\n`;
    }
    await task.destroy();
    return words.trim() || undefined;
  } catch { return undefined; }
}

function PdfPage({ document: pdf, number, width, label }: { document: PDFDocumentProxy; number: number; width: number; label: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(number === 1);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "600px" });
    if (holder.current) watcher.observe(holder.current);
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (!near || !width || !target) return;
    let current = true;
    let stop = () => {};
    void pdf.getPage(number).then((page) => {
      if (!current) return;
      const plain = page.getViewport({ scale: 1 });
      setRatio(plain.height / plain.width);
      const sharp = Math.min((width / plain.width) * Math.min(window.devicePixelRatio || 1, 2), Math.sqrt(MOST_PIXELS / (plain.width * plain.height)));
      const viewport = page.getViewport({ scale: sharp });
      target.width = Math.round(viewport.width);
      target.height = Math.round(viewport.height);
      const task = page.render({ canvas: target, viewport });
      stop = () => task.cancel();
      return task.promise;
    }).catch(() => undefined);
    // An empty canvas gives its memory back once the page is far from view.
    return () => { current = false; stop(); target.width = 0; target.height = 0; };
  }, [pdf, number, near, width]);

  return <div ref={holder} className="land-page" style={{ width, height: width * ratio }}><canvas ref={canvas} role="img" aria-label={label} /></div>;
}

export function PaperViewer({ item, file, link, t, onClose, onWhole }: { item: LandDocument; file: Blob; link?: string; t: LandCopy; onClose: () => void; /** Opens the document this page was taken from. */ onWhole?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const picture = useRef<HTMLImageElement>(null);
  const [zoom, setZoom] = useState(1);
  const [room, setRoom] = useState(0);
  const isPdf = item.type === "application/pdf";
  const isPicture = item.type.startsWith("image/");
  const isText = item.type.startsWith("text/") || item.type === "application/json";
  const [words, setWords] = useState<string | null>(null);

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const watcher = new ResizeObserver(() => setRoom(element.clientWidth - 16));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (isPicture) {
      const url = URL.createObjectURL(file);
      if (picture.current) picture.current.src = url;
      return () => URL.revokeObjectURL(url);
    }
    let current = true;
    if (isText) { void file.text().then((found) => { if (current) setWords(found); }).catch(() => { if (current) setFailed(true); }); return () => { current = false; }; }
    if (!isPdf) return;
    let close = () => {};
    openPdf(file)
      .then((task) => { if (!current) { void task.destroy(); return; } close = () => void task.destroy(); return task.promise.then((opened) => { if (current) setPdf(opened); }); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; close(); };
  }, [file, isPdf, isPicture, isText]);

  const share = async () => {
    const shared = new File([file], item.name, { type: item.type });
    if (navigator.canShare?.({ files: [shared] })) await navigator.share({ files: [shared] }).catch(() => undefined);
    else saveBlob(item.name, file);
  };
  const width = room * zoom;

  return (
    <dialog ref={dialog} className="land-viewer" aria-label={item.name} onClose={onClose}>
      <header>
        <b>{item.name}</b>
        <div className="land-actions">
          <button type="button" className="chip" aria-label={t.zoomOut} disabled={zoom <= 1} onClick={() => setZoom(Math.max(1, zoom - 0.5))}>−</button>
          <button type="button" className="chip" aria-label={t.zoomIn} disabled={zoom >= 4} onClick={() => setZoom(Math.min(4, zoom + 0.5))}>+</button>
          <button type="button" className="chip" onClick={() => void share()}>{t.sharePaper}</button>
          {onWhole && <button type="button" className="chip" onClick={onWhole}>{t.wholePaper}</button>}
          {link && <a className="chip" href={link} target="_blank" rel="noreferrer">{link.startsWith("https://drive.google.com/") ? t.driveCopy : t.openSite}</a>}
          <button type="button" className="cta" onClick={() => dialog.current?.close()}>{t.close}</button>
        </div>
      </header>
      <div ref={stage} className="land-viewer-stage">
        {/* A blob: address only exists in this browser, so next/image has nothing to fetch. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {isPicture && !failed && <img ref={picture} alt={item.name} style={{ width }} onError={() => setFailed(true)} />}
        {pdf && Array.from({ length: pdf.numPages }, (_, index) => <PdfPage key={index} document={pdf} number={index + 1} width={width} label={`${item.name}, ${t.page} ${index + 1}`} />)}
        {words !== null && <pre>{words}</pre>}
        {(failed || (!isPdf && !isPicture && !isText)) && <p>{t.cannotShow}</p>}
        {isPdf && !pdf && !failed && <p role="status">{t.papersReading}</p>}
      </div>
    </dialog>
  );
}
