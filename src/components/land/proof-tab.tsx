"use client";

import { useEffect, useRef, useState } from "react";
import { Sources } from "@/components/land/parcel-detail";
import { keptFor, usePapers } from "@/components/land/papers";
import type { LandCopy } from "@/land/copy";
import type { LandDocument } from "@/land/documents";
import type { LandPack, LandSource } from "@/land/pack";

export const hasProof = (pack: LandPack) => Boolean(pack.method?.length || pack.sources.some((source) => source.web));

/** The saved picture of a page. It is read from the device only when it is about to be seen. */
function SavedPicture({ item, address, t }: { item: LandDocument; address?: string; t: LandCopy }) {
  const { load, open } = usePapers();
  const holder = useRef<HTMLButtonElement>(null);
  const [near, setNear] = useState(false);
  const [url, setUrl] = useState("");
  const { id } = item;
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setNear(true); watcher.disconnect(); } }, { rootMargin: "400px" });
    if (holder.current) watcher.observe(holder.current);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let made = "";
    let current = true;
    load(id).then((file) => { if (file && current) { made = URL.createObjectURL(file); setUrl(made); } }).catch(() => undefined);
    return () => { current = false; if (made) URL.revokeObjectURL(made); };
  }, [near, id, load]);
  return (
    <button ref={holder} type="button" className="land-shot" aria-label={`${t.openPaper}: ${item.name}`} onClick={() => open(item, address)}>
      {/* A blob: address only exists in this browser, so next/image has nothing to fetch. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" />}
    </button>
  );
}

function SavedCopies({ source, t }: { source: LandSource; t: LandCopy }) {
  const { documents, open } = usePapers();
  const kept = keptFor(documents, source);
  const address = source.web?.address;
  if (!kept.length) return <p className="land-muted">{t.webNoCopy}</p>;
  return (
    <ul className="land-shots">{kept.map((item) => (
      <li key={item.id}>
        {item.type.startsWith("image/") && <SavedPicture item={item} address={address} t={t} />}
        <button type="button" className="land-paper" onClick={() => open(item, address)}>{item.name}</button>
      </li>
    ))}</ul>
  );
}

/** The steps that led to this file, and every web page behind it with the copy saved on the day. */
export function ProofTab({ pack, t }: { pack: LandPack; t: LandCopy }) {
  const pages = pack.sources.filter((source) => source.web);
  return (
    <div className="land-cards">
      <p className="land-lead">{t.proofIntro}</p>
      {pack.method && (
        <section className="tile land-card land-proof">
          <h2>{t.proofSteps}</h2>
          <ol>{pack.method.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <dl>
                <div><dt>{t.proofUsed}</dt><dd><Sources pack={pack} ids={step.sourceIds} t={t} /></dd></div>
                <div><dt>{t.proofDid}</dt><dd>{step.did}</dd></div>
                <div><dt>{t.proofResult}</dt><dd>{step.result}</dd></div>
              </dl>
            </li>
          ))}</ol>
        </section>
      )}
      {pages.length > 0 && <div className="land-lead"><h2>{t.webTitle} ({pages.length})</h2><p>{t.webHelp}</p></div>}
      {pages.map((source) => (
        <article key={source.id} className="tile land-card">
          <h2>{source.title}</h2>
          <SavedCopies source={source} t={t} />
          <p className="land-address"><a href={source.web!.address} target="_blank" rel="noreferrer">{source.web!.address}</a></p>
          <p>{t.webOpened} {source.web!.openedOn}. <b>{t.webTook}:</b> {source.web!.took}</p>
          {source.note && <p className="land-muted">{source.note}</p>}
        </article>
      ))}
    </div>
  );
}
