"use client";

import { useMemo, useState } from "react";
import type { MapTarget } from "@/components/land/ask-tab";
import { Sources } from "@/components/land/parcel-detail";
import type { LandCopy } from "@/land/copy";
import { linesOf } from "@/land/highlights";
import { formatDismil } from "@/land/measure";
import type { LandPack } from "@/land/pack";
import { traceOf, verdicts, type Verdict } from "@/land/trace";

const tone: Record<Verdict, string> = { agrees: "land-held", differs: "land-sold", "too-big": "land-part-sold", unclear: "land-unclear", "no-new": "land-unclear", "no-map": "land-unclear", "from-maps": "land-record-only" };

/** Cards drawn at a time, so that a long list stays quick on a phone. */
const STEP = 60;

/** Every line of a paper, followed from the paper to the old plot, the new plots, their khata, and any sale or case. */
export function TraceTab({ pack, t, onParcel, onMap, onTab }: { pack: LandPack; t: LandCopy; onParcel: (id: string) => void; onMap: (target: MapTarget) => void; onTab: (tab: "cases" | "findings") => void }) {
  const [groupId, setGroupId] = useState(pack.highlights[0]?.id ?? "");
  const [only, setOnly] = useState<Verdict | "cases" | "open" | "">("");
  const [limit, setLimit] = useState(STEP);
  const traces = useMemo(() => linesOf(pack, groupId).map((line) => traceOf(pack, line)), [pack, groupId]);
  const group = pack.highlights.find((item) => item.id === groupId);
  if (!group) return <div className="tile land-card"><p>{t.traceNone}</p></div>;
  const withCase = traces.filter((trace) => trace.cases.length).length;
  const isOpen = (trace: (typeof traces)[number]) => Boolean(trace.line.checks?.some((check) => check.result === "differs"));
  const shown = traces.filter((trace) => !only || (only === "cases" ? trace.cases.length > 0 : only === "open" ? isOpen(trace) : trace.verdict === only));
  const pick = (key: Verdict | "cases" | "open" | "", label: string, count: number) => count > 0 && <button key={key} type="button" className="chip" aria-pressed={only === key} onClick={() => { setOnly(key); setLimit(STEP); }}>{label} ({count})</button>;
  return (
    <div className="land-cards">
      <div className="tile land-card">
        <h2>{t.traceTitle}</h2>
        <ol className="land-guide">{t.traceSteps.map((step) => <li key={step}>{step}</li>)}</ol>
        <label>{t.tracePaper} <select value={groupId} onChange={(event) => { setGroupId(event.target.value); setOnly(""); setLimit(STEP); }}>{pack.highlights.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <p className="land-muted">{group.detail} <Sources pack={pack} ids={group.sourceIds} t={t} /></p>
        <div className="land-actions">{pick("", t.traceAll, traces.length)}{pick("open", t.proofOpen, traces.filter(isOpen).length)}{!group.around && verdicts.map((verdict) => pick(verdict, t.verdicts[verdict], traces.filter((trace) => trace.verdict === verdict).length))}{pick("cases", t.tabs.cases, withCase)}</div>
      </div>
      {shown.slice(0, limit).map(({ line, paper, divisions, news, verdict, events, cases, findings }) => (
        <article key={line.key} className="tile land-card land-trace">
          <p>{group.around ? <span className={`land-status land-${line.status}`}>{t.status[line.status]}</span> : <span className={`land-status ${tone[verdict]}`}>{t.verdicts[verdict]}</span>}{line.checks?.some((check) => check.result === "differs") && <> <span className="land-status land-sold">{t.proofOpen}</span></>}</p>
          <h2>{line.label}{!group.around && news.length > 0 && line.oldPlots.length > 0 ? ` → ${news.map((item) => item.plot).join(", ")}` : ""}</h2>
          {line.parcel.localName && <p className="land-local">{line.parcel.localName}</p>}
          <p className="land-muted">{group.around ? t.statusHelp[line.status] : t.verdictHelp[verdict]}</p>
          <ol>{!group.around && <>
            <li><b>{t.traceOnPaper}</b>
              <p>{paper ? paper.label : line.label}{line.dismil ? `: ${formatDismil(line.dismil)} ${t.dismil}` : ""}{paper?.original ? ` (${paper.original})` : ""}</p>
              <Sources pack={pack} ids={line.sourceIds} t={t} />
            </li>
            <li><b>{t.onCadastral}</b>
              {divisions.map((division) => <p key={division.old}>{t.oldPlot} {division.old}: {formatDismil(division.dismil)} {t.dismil}. {division.pieces.length > 1 ? `${division.pieces.length} ${t.dividedParts}` : t.dividedWhole}: {division.pieces.map((piece) => `${piece.plot ?? "?"} (${piece.percent}%)`).join(", ")}</p>)}
              {!divisions.length && <p>{line.old.length ? t.traceOutlineOnly : t.traceNoOutline}</p>}
            </li>
            <li><b>{t.onRevised}</b>
              {news.map(({ plot, percent, dismil, parcel }) => (
                <p key={plot}>{parcel ? <button type="button" className="land-link" onClick={() => onParcel(parcel.id)}><b>{plot}</b></button> : <b>{plot}</b>}{percent ? `: ${percent}% ${t.traceOfOld}, ${formatDismil(dismil!)} ${t.dismil}` : verdict === "differs" ? `: ${t.traceElsewhere}` : ""}. {parcel?.khata ? `${t.khata} ${parcel.khata}` : t.traceNoKhata}{parcel?.recordedHolder ? `, ${parcel.recordedHolder.name}` : ""} {parcel?.recordedHolder && <Sources pack={pack} ids={parcel.recordedHolder.sourceIds} t={t} />}</p>
              ))}
              {!news.length && <p>{t.verdictHelp["no-new"]}</p>}
            </li>
            <li><b>{t.traceNow}</b>
              <p><span className={`land-status land-${line.status}`}>{t.status[line.status]}</span> {t.statusHelp[line.status]}</p>
              {events.map((event) => <p key={event.id}>{event.date ? `${event.date}: ` : ""}{event.title} <Sources pack={pack} ids={event.sourceIds} t={t} /></p>)}
            </li>
            <li><b>{t.tabs.cases}</b>
              {cases.map((item) => <p key={item.id}><button type="button" className="land-link" onClick={() => onTab("cases")}><b>{item.title}</b></button>{item.number ? ` · ${item.number}` : ""}. {item.lastKnown.text} <Sources pack={pack} ids={item.lastKnown.sourceIds} t={t} /></p>)}
              {!cases.length && <p>{t.traceNoCase}</p>}
            </li></>}
            {line.checks && <li><b>{t.proofChecks}</b><ul className="land-checks">{line.checks.map((check) => <li key={check.step}><span className={`land-status ${check.result === "agrees" ? "land-held" : check.result === "differs" ? "land-sold" : ""}`}>{t.proofResults[check.result]}</span> <b>{check.step}:</b> {check.found} <Sources pack={pack} ids={check.sourceIds} t={t} /></li>)}</ul></li>}
            {findings.length > 0 && <li><b>{t.tabs.findings}</b>{findings.map((item) => <p key={item.id}><button type="button" className="land-link" onClick={() => onTab("findings")}>{item.title}</button></p>)}</li>}
          </ol>
          <div className="land-actions">
            {(line.old.length > 0 || divisions.length > 0) && <button type="button" className="chip" onClick={() => onMap({ parcelId: line.parcelId, map: "cadastral", points: divisions[0]?.ring ?? line.old.flat() })}>{t.onCadastral}</button>}
            {line.now.length > 0 && <button type="button" className="chip" onClick={() => onMap({ parcelId: line.parcelId, map: "revisional", points: line.now.flat() })}>{t.onRevised}</button>}
            {divisions.length > 0 && <button type="button" className="cta" onClick={() => onMap({ parcelId: line.parcelId, map: "both", points: divisions[0].ring })}>{t.traceBoth}</button>}
            <button type="button" className="chip" onClick={() => onParcel(line.parcelId)}>{t.details}</button>
          </div>
        </article>
      ))}
      {shown.length > limit && <button type="button" className="cta" onClick={() => setLimit(limit + STEP)}>{t.traceMore} ({shown.length - limit})</button>}
    </div>
  );
}
