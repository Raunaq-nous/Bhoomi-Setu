"use client";

import type { ReactNode } from "react";
import type { LandPack, LandParcel, LandShape } from "@/land/pack";
import { areaDismil, areaSquareMetres, centreOf, formatDismil, formatLocalArea, googleEarthUrl, googleMapsUrl, sideLengths, metresToFeet } from "@/land/measure";
import { oldOnMaps } from "@/land/highlights";
import { caseIsDue, compareAreas, eventsForParcel } from "@/land/records";
import type { LandCopy } from "@/land/copy";
import { AddDetail, Evidence, type MapTarget } from "@/components/land/ask-tab";
import { PaperLink, ParcelPapers } from "@/components/land/papers";
import { RegisterCheck } from "@/components/land/register-check";

/** Names each paper behind a fact, and links to it when the pack has a link. */
export function Sources({ pack, ids, t }: { pack: LandPack; ids: string[]; t: LandCopy }) {
  return (
    <span className="land-sources">
      {ids.map((id) => {
        const source = pack.sources.find((item) => item.id === id);
        return source && <PaperLink key={id} source={source} t={t} />;
      })}
    </span>
  );
}

export function Measurement({ corners, katthaDismil, t }: { corners: LandShape["corners"]; katthaDismil: number; t: LandCopy }) {
  const dismil = areaDismil(corners);
  const sides = sideLengths(corners);
  return (
    <div className="land-measure">
      {corners.length >= 3 && <p className="land-measure-big"><b>{formatDismil(dismil)}</b> {t.dismil}</p>}
      {corners.length >= 3 && <p>{formatLocalArea(dismil, katthaDismil)} {t.local} · {(dismil / 100).toFixed(3)} {t.acre} · {Math.round(areaSquareMetres(corners)).toLocaleString("en-IN")} {t.sqm}</p>}
      {sides.length > 0 && <p>{t.sides}: {sides.map((side) => `${Math.round(metresToFeet(side))} ${t.ft}`).join(", ")}</p>}
      {corners.length >= 3 && <p>{t.perimeter}: {Math.round(metresToFeet(sides.reduce((total, side) => total + side, 0)))} {t.ft}</p>}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="land-section"><h3>{title}</h3>{children}</section>;

export function ParcelDetail({ pack, parcel, t, locale, onFocus, onDraw, onEdit, onDelete, onKml, onTab, onMap, onChange, today, photos, onHome }: {
  pack: LandPack; parcel: LandParcel; t: LandCopy; locale: "en" | "hi";
  onFocus: () => void; onDraw: () => void; onEdit: (shape: LandShape) => void; onDelete: (shape: LandShape) => void; onKml: () => void; onTab: (tab: "cases" | "findings") => void;
  onMap: (target: MapTarget) => void; onChange: (pack: LandPack) => void; today: string; photos: ReactNode; onHome: () => void;
}) {
  const place = pack.places.find((item) => item.id === parcel.placeId)!;
  const shapes = pack.shapes.filter((shape) => shape.parcelId === parcel.id);
  const survey = shapes.filter((shape) => shape.survey);
  const own = shapes.filter((shape) => !shape.survey);
  const events = eventsForParcel(pack.events, parcel.id);
  const cases = pack.cases.filter((item) => item.parcelIds.includes(parcel.id));
  const findings = pack.findings.filter((item) => item.parcelIds.includes(parcel.id) && !item.settled);
  const comparison = compareAreas(parcel);
  const worked = oldOnMaps(parcel);
  /** The papers behind a line at the top, taken from the areas that name it. */
  const from = (match: (item: LandParcel["areas"][number]) => boolean) => [...new Set(parcel.areas.filter(match).flatMap((item) => item.sourceIds))];
  const spot = own[0] ? centreOf(own[0].corners) : parcel.pin?.position ?? (survey[0] && centreOf(survey[0].corners));
  const compareWith = parcel.areas.filter((item) => item.kind === "recorded" || item.kind === "declared");
  return (
    <article className="land-detail" aria-live="polite">
      <header>
        <p className="land-place">{locale === "hi" ? place.nameHi ?? place.name : place.name}{place.detail ? ` · ${place.detail}` : ""}</p>
        <h2>{t.plot} {parcel.plot}</h2>
        {parcel.localName && <p className="land-local">{parcel.localName}</p>}
        <p><span className={`land-status land-${parcel.status}`}>{t.status[parcel.status]}</span> <span className="land-muted">{t.statusHelp[parcel.status]}</span></p>
      </header>

      <dl className="land-facts">
        {parcel.khata && <div><dt>{t.khata}</dt><dd>{parcel.khata}<Sources pack={pack} ids={from((item) => item.kind === "recorded" && item.label.includes(parcel.khata!))} t={t} /></dd></div>}
        {parcel.oldPlots.length > 0 && <div><dt>{t.oldPlot}</dt><dd>{parcel.oldPlots.join(", ")}<Sources pack={pack} ids={from((item) => parcel.oldPlots.some((plot) => item.label.includes(`old plot ${plot}`)))} t={t} /></dd></div>}
        {worked.length > 0 && <div><dt>{t.oldFromMaps}</dt><dd>{worked.map((item) => `${item.plot} (${item.percent}%)`).join(", ")}<small className="land-muted"> {parcel.oldPlots.length === 0 ? t.oldNoPaper : worked.some((item) => parcel.oldPlots.includes(item.plot)) ? t.oldAgrees : t.oldDiffers}</small></dd></div>}
        {parcel.recordedHolder && <div><dt>{t.recordedHolder}</dt><dd>{parcel.recordedHolder.name}<Sources pack={pack} ids={parcel.recordedHolder.sourceIds} t={t} /></dd></div>}
        {parcel.declaredBy.length > 0 && <div><dt>{t.declaredBy}</dt><dd>{parcel.declaredBy.join(", ")}<Sources pack={pack} ids={from((item) => item.kind === "declared")} t={t} /></dd></div>}
      </dl>

      <h3>{t.evidence}</h3>
      <Evidence pack={pack} parcel={parcel} t={t} onMap={onMap} />

      <div className="land-actions">
        {spot && <button type="button" className="chip" onClick={onFocus}>{t.showOnMap}</button>}
        <button type="button" className="chip" onClick={onDraw}>{t.draw}</button>
        {spot && <a className="chip" href={googleEarthUrl(spot)} target="_blank" rel="noreferrer">{t.earth}</a>}
        {spot && <a className="chip" href={googleMapsUrl(spot)} target="_blank" rel="noreferrer">{t.maps}</a>}
        {spot && <button type="button" className="chip" onClick={onKml}>{t.kml}</button>}
        {spot && <button type="button" className="chip" onClick={onHome}>⌂ {t.homeSet}</button>}
      </div>
      <p className="land-muted">{parcel.pin ? t.pinNote : shapes.length ? null : t.noPin}{parcel.pin && <Sources pack={pack} ids={parcel.pin.sourceIds} t={t} />}</p>
      {parcel.pin?.note && <p className="land-muted">{parcel.pin.note}</p>}

      {(parcel.status === "neighbour" || parcel.register) && <RegisterCheck key={parcel.id} pack={pack} parcel={parcel} today={today} t={t} onChange={onChange} />}

      {parcel.areas.length > 0 && (
        <Section title={t.areas}>
          <div className="land-table"><table>
            <thead><tr><th>{t.paperSays}</th><th>{t.dismil}</th><th>{t.local}</th><th>{t.source}</th></tr></thead>
            <tbody>{parcel.areas.map((item, index) => (
              <tr key={index}>
                <td>{t.areaKinds[item.kind]}<small>{item.label}{item.original ? ` (${item.original})` : ""}</small>{item.note && <small>{item.note}</small>}</td>
                <td>{formatDismil(item.dismil)}</td>
                <td>{formatLocalArea(item.dismil, pack.katthaDismil)}</td>
                <td><Sources pack={pack} ids={item.sourceIds} t={t} /></td>
              </tr>
            ))}</tbody>
          </table></div>
          {comparison.result !== "none" && <p className={comparison.result === "over" ? "land-over" : "land-muted"}>{t.compare[comparison.result]}</p>}
        </Section>
      )}

      <Section title={t.measured}>
        {own.length === 0 && <p className="land-muted">{t.noShape}</p>}
        {own.map((shape) => {
          const dismil = areaDismil(shape.corners);
          return (
            <div key={shape.id} className="land-shape">
              <p><b>{shape.name}</b> <span className="land-muted">{shape.savedAt}</span></p>
              <Measurement corners={shape.corners} katthaDismil={pack.katthaDismil} t={t} />
              <ul>{compareWith.map((item, index) => {
                const gap = dismil - item.dismil;
                const label = `${t.areaKinds[item.kind]} (${formatDismil(item.dismil)})`;
                return <li key={index}>{Math.abs(gap) <= 1 ? `${t.same} ${label}` : `${formatDismil(Math.abs(gap))} ${t.dismil} ${gap > 0 ? t.more : t.less} ${label}`}</li>;
              })}</ul>
              <div className="land-actions"><button type="button" className="chip" onClick={() => onEdit(shape)}>{t.edit}</button><button type="button" className="chip" onClick={() => onDelete(shape)}>{t.delete}</button></div>
            </div>
          );
        })}
        {own.length > 0 && <p className="land-muted">{t.approximate}</p>}
      </Section>

      {survey.length > 0 && (
        <Section title={t.surveyOutline}>
          <p className="land-muted">{t.surveyHelp}</p>
          {survey.map((shape) => (
            <div key={shape.id} className="land-shape">
              <p><b>{shape.name}</b></p>
              <Measurement corners={shape.corners} katthaDismil={pack.katthaDismil} t={t} />
              <p className="land-muted">{shape.survey!.note}<Sources pack={pack} ids={shape.survey!.sourceIds} t={t} /></p>
            </div>
          ))}
        </Section>
      )}

      {parcel.boundaries.length > 0 && (
        <Section title={t.boundaries}>{parcel.boundaries.map((item, index) => (
          <div key={index} className="land-boundary">
            {item.label && <p>{item.label}</p>}
            <dl>{(["north", "south", "east", "west"] as const).map((side) => item[side] && <div key={side}><dt>{t[side]}</dt><dd>{item[side]}</dd></div>)}</dl>
            <Sources pack={pack} ids={item.sourceIds} t={t} />
          </div>
        ))}</Section>
      )}

      <Section title={t.events}>
        {events.length === 0 ? <p className="land-muted">{t.noEvents}</p> : (
          <ol className="land-events">{events.map((event) => (
            <li key={event.id}><time>{event.date ?? t.undated}</time><div><b>{event.title}</b>{event.detail && <p>{event.detail}</p>}{event.holderAfter && <p>{t.holderThen}: {event.holderAfter}</p>}<Sources pack={pack} ids={event.sourceIds} t={t} /></div></li>
          ))}</ol>
        )}
      </Section>

      {photos}
      <ParcelPapers pack={pack} parcel={parcel} t={t} />
      {cases.length > 0 && <Section title={t.casesHere}>{cases.map((item) => <button key={item.id} type="button" className="land-link" onClick={() => onTab("cases")}>{item.title}</button>)}</Section>}
      {findings.length > 0 && <Section title={t.findingsHere}>{findings.map((item) => <button key={item.id} type="button" className="land-link" onClick={() => onTab("findings")}>{item.title}</button>)}</Section>}
      {parcel.notes.length > 0 && <Section title={t.notes}>{parcel.notes.map((note, index) => <p key={index}>{note.text}<Sources pack={pack} ids={note.sourceIds} t={t} /></p>)}</Section>}
      <AddDetail key={parcel.id} pack={pack} parcelId={parcel.id} today={today} t={t} onChange={onChange} />
    </article>
  );
}

export const dueCount = (pack: LandPack, today: string) => pack.cases.filter((item) => caseIsDue(item, today)).length;
