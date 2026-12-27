"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { LandPack, LandParcel, Position, SurveyKind } from "@/land/pack";
import { containsAadhaar } from "@/land/pack";
import { addTold, ask, factsOf, type Answer, type Fact } from "@/land/ask";
import { DEFAULT_MODEL, linesToSend, writeAnswer, type WrittenAnswer } from "@/land/written-answer";
import { forgetKey, loadKey, storeKey } from "@/land/storage";
import { formatDismil } from "@/land/measure";
import type { LandCopy } from "@/land/copy";
import { Sources } from "@/components/land/parcel-detail";
import { usePapers } from "@/components/land/papers";

/** Saves what someone knows about a plot, with that person as the source. */
export function AddDetail({ pack, parcelId, today, t, onChange }: { pack: LandPack; parcelId?: string; today: string; t: LandCopy; onChange: (pack: LandPack) => void }) {
  const [plot, setPlot] = useState("");
  const [note, setNote] = useState("");
  const [teller, setTeller] = useState("");
  const [result, setResult] = useState("");
  const target = parcelId ?? plot;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!target || !note.trim() || !teller.trim()) return;
    if (containsAadhaar([note, teller])) { setResult(t.detailAadhaar); return; }
    onChange(addTold(pack, target, note, teller, today));
    setNote("");
    setResult(t.detailSaved);
  };
  return (
    <details className="land-add"><summary>{t.addDetail}</summary>
      <form className="land-form" onSubmit={submit}>
        {!parcelId && <label>{t.detailPlot}<select value={plot} onChange={(event) => setPlot(event.target.value)} required><option value="" />{pack.parcels.map((parcel) => <option key={parcel.id} value={parcel.id}>{pack.places.find((place) => place.id === parcel.placeId)?.name} {parcel.plot}</option>)}</select></label>}
        <label>{t.detailText}<textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} required /></label>
        <label>{t.detailWho}<input value={teller} onChange={(event) => setTeller(event.target.value)} required /></label>
        <button type="submit" className="cta">{t.detailSave}</button>
      </form>
      <p role="status">{result}</p>
    </details>
  );
}

function Written({ pack, question, facts, t }: { pack: LandPack; question: string; facts: Fact[]; t: LandCopy }) {
  const [key, setKey] = useState("");
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<WrittenAnswer | null>(null);
  const [problem, setProblem] = useState("");
  const lines = useMemo(() => linesToSend(pack, facts), [pack, facts]);
  useEffect(() => { loadKey().then((stored) => { if (stored) { setKey(stored.key); setModel(stored.model); } }).catch(() => undefined); }, []);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setProblem(""); setAnswer(null);
    try {
      void storeKey({ key: key.trim(), model: model.trim() }).catch(() => undefined);
      setAnswer(await writeAnswer({ key: key.trim(), model: model.trim(), question, lines }));
    } catch (error) { setProblem(error instanceof Error ? error.message : ""); }
    setBusy(false);
  };
  return (
    <details className="tile land-write"><summary>{t.writeTitle}</summary>
      <p>{t.writeHelp}</p>
      <details><summary>{t.writeSee} ({lines.length})</summary><p><b>{question}</b></p><ol className="land-sent">{lines.map((line) => <li key={line}>{line}</li>)}</ol></details>
      <form className="land-form" onSubmit={(event) => void send(event)}>
        <label>{t.writeKey}<input type="password" autoComplete="off" value={key} onChange={(event) => setKey(event.target.value)} required /><small>{t.writeKeyHelp}</small></label>
        <label>{t.writeModel}<input value={model} onChange={(event) => setModel(event.target.value)} required /></label>
        <div className="land-actions"><button type="submit" className="cta" disabled={busy}>{t.writeGo}</button>{key && <button type="button" className="chip" onClick={() => { setKey(""); void forgetKey().catch(() => undefined); }}>{t.writeForget}</button>}</div>
      </form>
      <div role="status">
        {busy && <p>{t.writeBusy}</p>}
        {problem && <p className="land-over">{t.writeFailed} {problem}</p>}
        {answer && (
          <div className="land-answer">
            <p>{answer.text}</p>
            <p className="land-muted">{answer.cited.length ? t.writeCheck : t.writeUncited}</p>
            {answer.unknown.length > 0 && <p className="land-over">{t.writeUnknown} {answer.unknown.join(", ")}</p>}
            <ul>{answer.cited.map((number) => <li key={number}>[{number}] {facts[number - 1].title}<Sources pack={pack} ids={facts[number - 1].sourceIds} t={t} /></li>)}</ul>
          </div>
        )}
      </div>
    </details>
  );
}

export type MapTarget = { parcelId?: string; map: "satellite" | "both" | SurveyKind; position?: Position; /** What to fit on the screen, if not the plot itself. */ points?: Position[] };

export function AskTab({ pack, t, today, onChange, onParcel, onMap }: { pack: LandPack; t: LandCopy; today: string; onChange: (pack: LandPack) => void; onParcel: (id: string) => void; onMap: (target: MapTarget) => void }) {
  const { documents, open } = usePapers();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const facts = useMemo(() => factsOf(pack, documents), [pack, documents]);
  const answer = useMemo<Answer | null>(() => (asked ? ask(pack, facts, asked) : null), [pack, facts, asked]);
  const name = (parcel: LandParcel) => `${pack.places.find((place) => place.id === parcel.placeId)?.name} ${parcel.plot}`;
  const sum = (parcel: LandParcel, kind: "recorded" | "declared") => parcel.areas.filter((item) => item.kind === kind).reduce((total, item) => total + item.dismil, 0);
  return (
    <div className="land-ask">
      <form className="tile" onSubmit={(event) => { event.preventDefault(); setAsked(question.trim()); }}>
        <h2>{t.askTitle}</h2>
        <p className="land-muted">{t.askIntro}</p>
        <div className="land-ask-line"><input type="search" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={t.askHint} aria-label={t.askTitle} /><button type="submit" className="cta">{t.askGo}</button></div>
      </form>
      {answer && (
        <div className="tile land-found" aria-live="polite">
          {!answer.facts.length && !answer.parcels.length && !answer.spots.length && <p>{t.askNone}</p>}
          {answer.parcels.length > 0 && (
            <><h3>{t.askPlots} ({answer.parcels.length})</h3>
              <ul className="land-hits">{answer.parcels.slice(0, 60).map((parcel) => (
                <li key={parcel.id}>
                  <button type="button" className="land-link" onClick={() => onParcel(parcel.id)}><b>{name(parcel)}</b></button>
                  <small>{[parcel.khata && `${t.khata} ${parcel.khata}`, parcel.oldPlots.length > 0 && `${t.oldPlot} ${parcel.oldPlots.join(", ")}`, sum(parcel, "recorded") > 0 && `${t.areaKinds.recorded}: ${formatDismil(sum(parcel, "recorded"))}`, sum(parcel, "declared") > 0 && `${t.areaKinds.declared}: ${formatDismil(sum(parcel, "declared"))}`].filter(Boolean).join(" · ")} <span className={`land-status land-${parcel.status}`}>{t.status[parcel.status]}</span></small>
                  <Evidence pack={pack} parcel={parcel} t={t} onMap={onMap} />
                </li>
              ))}</ul></>
          )}
          {answer.spots.length > 0 && (
            <><h3>{t.askSpots}</h3>
              <ul className="land-hits">{answer.spots.map((spot, index) => <li key={index}><button type="button" className="chip" onClick={() => onMap({ map: spot.survey, position: spot.position })}>{spot.survey === "cadastral" ? t.oldNumber : t.newNumber} {spot.number}</button> <small>{spot.sheet.title}</small></li>)}</ul></>
          )}
          {answer.facts.length > 0 && (
            <><h3>{t.askFacts}</h3>
              <ul className="land-hits">{answer.facts.map((fact) => (
                <li key={fact.id}>
                  <small>{t.askKinds[fact.kind]}{fact.date ? ` · ${fact.date}` : ""}</small>
                  <b>{fact.title}</b>
                  {fact.text && <p>{fact.text}</p>}
                  <Sources pack={pack} ids={fact.sourceIds} t={t} />
                  {fact.documentId && <button type="button" className="chip" onClick={() => { const item = documents.find((other) => other.id === fact.documentId); if (item) open(item); }}>{t.openPaper}</button>}
                  {fact.kind !== "plot" && fact.parcelIds.length > 0 && <p className="land-actions">{fact.parcelIds.slice(0, 8).map((id) => { const parcel = pack.parcels.find((item) => item.id === id)!; return <button key={id} type="button" className="chip" onClick={() => onParcel(id)}>{name(parcel)}</button>; })}{fact.parcelIds.length > 8 && `+${fact.parcelIds.length - 8}`}</p>}
                </li>
              ))}</ul></>
          )}
        </div>
      )}
      {answer && answer.facts.length > 0 && <Written key={asked} pack={pack} question={asked} facts={answer.facts} t={t} />}
      <div className="tile"><AddDetail pack={pack} today={today} t={t} onChange={onChange} /></div>
    </div>
  );
}

/** One tap to the plot on each map and to its khatiyan. */
export function Evidence({ pack, parcel, t, onMap }: { pack: LandPack; parcel: LandParcel; t: LandCopy; onMap: (target: MapTarget) => void }) {
  const { documents, open } = usePapers();
  const places = new Set(pack.sheets.filter((sheet) => sheet.placeId === parcel.placeId).map((sheet) => sheet.survey));
  const known = Boolean(parcel.pin) || pack.shapes.some((shape) => shape.parcelId === parcel.id) || pack.highlights.some((group) => group.items.some((item) => item.parcelId === parcel.id && (item.old.length || item.now.length)));
  const khatiyan = [...new Set([...(parcel.recordedHolder?.sourceIds ?? []), ...parcel.areas.filter((item) => item.kind === "recorded").flatMap((item) => item.sourceIds)])].flatMap((id) => pack.sources.find((source) => source.id === id) ?? []);
  return (
    <div className="land-actions land-evidence" role="group" aria-label={t.evidence}>
      {([["cadastral", t.onCadastral], ["revisional", t.onRevised]] as const).map(([map, label]) => <button key={map} type="button" className="chip" disabled={!known || !places.has(map)} title={places.has(map) ? undefined : t.notOnSheet} onClick={() => onMap({ parcelId: parcel.id, map })}>{label}</button>)}
      <button type="button" className="chip" disabled={!known} onClick={() => onMap({ parcelId: parcel.id, map: "satellite" })}>{t.onSatellite}</button>
      {khatiyan.map((source) => {
        const kept = documents.find((item) => item.sourceIds.includes(source.id));
        const label = `${t.khatiyanPaper}${khatiyan.length > 1 ? `: ${source.title}` : ""}`;
        return kept ? <button key={source.id} type="button" className="chip" onClick={() => open(kept, source.url)}>{label}</button> : source.url ? <a key={source.id} className="chip" href={source.url} target="_blank" rel="noreferrer">{label}</a> : null;
      })}
    </div>
  );
}
