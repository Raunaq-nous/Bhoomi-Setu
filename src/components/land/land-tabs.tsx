"use client";

import { useState, type FormEvent } from "react";
import type { LandCase, LandFinding, LandPack } from "@/land/pack";
import { caseIsDue, endOfPartialDate } from "@/land/records";
import type { LandCopy } from "@/land/copy";
import { Sources } from "@/components/land/parcel-detail";
import { PaperLink, PapersPanel } from "@/components/land/papers";

type Common = { pack: LandPack; t: LandCopy; today: string; onParcel: (id: string) => void };

function ParcelLinks({ pack, ids, t, onParcel }: { pack: LandPack; ids: string[]; t: LandCopy; onParcel: (id: string) => void }) {
  if (!ids.length) return null;
  return (
    <p className="land-actions">{ids.map((id) => {
      const parcel = pack.parcels.find((item) => item.id === id)!;
      return <button key={id} type="button" className="chip" onClick={() => onParcel(id)}>{pack.places.find((place) => place.id === parcel.placeId)?.name} {parcel.plot}</button>;
    })}<span className="land-visually-hidden">{t.plots}</span></p>
  );
}

function CaseCard({ item, pack, t, today, onParcel, onCheck }: Common & { item: LandCase; onCheck: (check: LandCase["checks"][number]) => void }) {
  const [result, setResult] = useState("");
  const [nextDate, setNextDate] = useState("");
  const due = caseIsDue(item, today);
  const upcoming = item.checks.at(-1)?.nextDate ?? item.nextDate;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!result.trim()) return;
    onCheck({ date: today, result: result.trim(), ...(nextDate ? { nextDate } : {}) });
    setResult("");
    setNextDate("");
  };
  return (
    <article className="tile land-card">
      <p><span className={`land-status ${item.closed ? "" : due ? "land-unclear" : "land-held"}`}>{item.closed ? t.closed : due ? t.due : t.checked}</span> <span className="land-muted">{t.where[item.whereRecorded]}</span></p>
      <h2>{item.title}</h2>
      <p>{item.about}</p>
      <dl className="land-facts">
        <div><dt>{t.forum}</dt><dd>{item.forum}</dd></div>
        {item.number && <div><dt>{t.number}</dt><dd>{item.number}</dd></div>}
        {item.parties && <div><dt>{t.parties}</dt><dd>{item.parties}</dd></div>}
        <div><dt>{t.lastKnown}</dt><dd>{item.lastKnown.date ? `${item.lastKnown.date}: ` : ""}{item.lastKnown.text}<Sources pack={pack} ids={item.lastKnown.sourceIds} t={t} /></dd></div>
        {upcoming && <div><dt>{t.nextDate}</dt><dd>{upcoming}</dd></div>}
      </dl>
      <ParcelLinks pack={pack} ids={item.parcelIds} t={t} onParcel={onParcel} />
      {item.lookups.length > 0 && <h3>{t.lookup}</h3>}
      {item.lookups.map((lookup) => (
        <div key={lookup.label} className="land-lookup">
          <p><b>{lookup.label}</b> {lookup.url && <a href={lookup.url} target="_blank" rel="noreferrer">{t.openSite}</a>}</p>
          <ol>{lookup.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        </div>
      ))}
      <h3>{t.checks}</h3>
      {item.checks.length === 0 ? <p className="land-muted">{t.noChecks}</p> : <ul>{item.checks.map((check, index) => <li key={index}>{check.date}: {check.result}{check.nextDate ? ` (${t.nextDate}: ${check.nextDate})` : ""}</li>)}</ul>}
      {!item.closed && (
        <form className="land-form" onSubmit={submit}>
          <label>{t.checkResult}<textarea value={result} onChange={(event) => setResult(event.target.value)} rows={2} required /></label>
          <label>{t.checkNext}<input type="date" value={nextDate} onChange={(event) => setNextDate(event.target.value)} /></label>
          <button type="submit" className="cta">{t.saveCheck}</button>
        </form>
      )}
    </article>
  );
}

export function CasesTab({ onCheck, ...common }: Common & { onCheck: (id: string, check: LandCase["checks"][number]) => void }) {
  return <div className="land-cards"><p className="land-lead">{common.t.caseIntro}</p>{common.pack.cases.map((item) => <CaseCard key={item.id} item={item} {...common} onCheck={(check) => onCheck(item.id, check)} />)}</div>;
}

function FindingCard({ item, pack, t, onParcel, onSettle }: Common & { item: LandFinding; onSettle: (note: string | null) => void }) {
  const [note, setNote] = useState("");
  return (
    <article className="tile land-card">
      <p><span className={`land-status ${item.settled ? "land-held" : item.priority === "first" ? "land-sold" : "land-part-sold"}`}>{item.settled ? t.settled : t.priority[item.priority]}</span></p>
      <h2>{item.title}</h2>
      <p>{item.detail}</p>
      <p><b>{t.action}:</b> {item.action}</p>
      <ParcelLinks pack={pack} ids={item.parcelIds} t={t} onParcel={onParcel} />
      <Sources pack={pack} ids={item.sourceIds} t={t} />
      {item.settled
        ? <p>{item.settled.date}: {item.settled.note} <button type="button" className="chip" onClick={() => onSettle(null)}>{t.reopen}</button></p>
        : <form className="land-form" onSubmit={(event) => { event.preventDefault(); if (note.trim()) { onSettle(note.trim()); setNote(""); } }}><label>{t.settleNote}<input value={note} onChange={(event) => setNote(event.target.value)} required /></label><button type="submit" className="chip">{t.settle}</button></form>}
    </article>
  );
}

export function FindingsTab({ onSettle, ...common }: Common & { onSettle: (id: string, note: string | null) => void }) {
  const order = { first: 0, next: 1, small: 2 };
  const findings = [...common.pack.findings].sort((a, b) => Number(Boolean(a.settled)) - Number(Boolean(b.settled)) || order[a.priority] - order[b.priority]);
  return <div className="land-cards"><p className="land-lead">{common.t.findingIntro}</p>{findings.map((item) => <FindingCard key={item.id} item={item} {...common} onSettle={(note) => onSettle(item.id, note)} />)}</div>;
}

export function HistoryTab({ pack, t, onParcel }: Common) {
  const events = [...pack.events].sort((a, b) => endOfPartialDate(b.date ?? "0000").localeCompare(endOfPartialDate(a.date ?? "0000")));
  return (
    <div className="tile land-card"><p className="land-lead">{t.historyIntro}</p>
      <ol className="land-events">{events.map((event) => <li key={event.id}><time>{event.date ?? t.undated}</time><div><b>{event.title}</b>{event.detail && <p>{event.detail}</p>}<Sources pack={pack} ids={event.sourceIds} t={t} /><ParcelLinks pack={pack} ids={event.parcelIds} t={t} onParcel={onParcel} /></div></li>)}</ol>
    </div>
  );
}

function Pages({ pack, id, t }: { pack: LandPack; id: string; t: LandCopy }) {
  const pages = pack.sources.filter((source) => source.partOf === id);
  if (!pages.length) return null;
  return <details><summary>{t.partPages} ({pages.length})</summary><ul className="land-papers">{pages.map((source) => <li key={source.id}><PaperLink source={source} t={t} /></li>)}</ul></details>;
}

export function PapersTab({ pack, t }: Common) {
  return (
    <div className="tile land-card"><PapersPanel pack={pack} t={t} /><p className="land-lead">{t.papersIntro}</p>
      {(["read", "partly-read", "not-read", "duplicate", "unusable"] as const).map((reading) => {
        // Single pages are listed under the document they were taken from.
        const sources = pack.sources.filter((source) => source.reading === reading && !source.partOf);
        if (!sources.length) return null;
        return <details key={reading} open={reading !== "duplicate"}><summary>{t.reading[reading]} ({sources.length})</summary><ul className="land-papers">{sources.map((source) => <li key={source.id}><PaperLink source={source} t={t} /><small>{[source.kind, source.date, source.note].filter(Boolean).join(" · ")}</small><Pages pack={pack} id={source.id} t={t} /></li>)}</ul></details>;
      })}
    </div>
  );
}
