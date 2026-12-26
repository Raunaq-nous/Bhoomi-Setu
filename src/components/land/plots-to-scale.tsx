"use client";

import { useState } from "react";
import { account, inMetres, sideOf, type Line } from "@/land/highlights";
import type { LandPack } from "@/land/pack";
import { formatDismil, formatLocalArea } from "@/land/measure";
import type { LandCopy } from "@/land/copy";
import { Sources } from "@/components/land/parcel-detail";

/** Every line of the highlighted papers, drawn at one scale so that sizes can be compared by eye. */
export function PlotsToScale({ pack, lines, selectedId, t, onSelect }: { pack: LandPack; lines: Line[]; selectedId?: string; t: LandCopy; onSelect: (id: string) => void }) {
  const [size, setSize] = useState(0.7);
  const totals = account(lines);
  const groups = [...new Set(lines.map((line) => line.group))];
  const bar = size >= 1.4 ? 25 : 100;
  return (
    <section className="tile land-account">
      <h2>{t.scaleTitle}</h2>
      <p className="land-muted">{t.scaleHelp}</p>
      <dl className="land-facts">
        <div><dt>{t.account}</dt><dd><b>{totals.total}</b> {t.accountOf}</dd></div>
        <div><dt>{t.accountOld}</dt><dd><b>{totals.old}</b> / {totals.total}</dd></div>
        <div><dt>{t.accountNew}</dt><dd><b>{totals.now}</b> / {totals.total}</dd></div>
        <div><dt>{t.accountMissing}</dt><dd><b>{totals.missing.length}</b></dd></div>
      </dl>
      <div className="land-size">
        <label>{t.scaleSize} <input type="range" min={0.3} max={3} step={0.1} value={size} onChange={(event) => setSize(Number(event.target.value))} /></label>
        <span><i style={{ width: bar * size }} /> {t.metresWide} {bar} {t.metres}</span>
      </div>
      {groups.map((group) => {
        const own = lines.filter((line) => line.group === group).sort((a, b) => (b.dismil ?? 0) - (a.dismil ?? 0));
        const sum = own.reduce((total, line) => total + (line.dismil ?? 0), 0);
        return (
          <div key={group.id}>
            <h3>{group.title}</h3>
            <p className="land-muted">{group.detail} <b>{formatDismil(sum)} {t.dismil}</b> ({(sum / 100).toFixed(2)} {t.acre}) {t.accountTotal}. <Sources pack={pack} ids={group.sourceIds} t={t} /></p>
            <ul className="land-scale">{own.map((line) => {
              const rings = line.old.length && line.oldPlots.length ? line.old : line.now;
              const parts = rings.map((ring) => inMetres(ring));
              const side = line.dismil ? sideOf(line.dismil) : 0;
              const reach = Math.max(6, side / 2, ...parts.flat().map(([x, y]) => Math.max(Math.abs(x), Math.abs(y)))) + 2;
              const room = reach * 2 * size;
              return (
                <li key={line.key}><button type="button" aria-pressed={line.parcelId === selectedId} title={line.note} onClick={() => onSelect(line.parcelId)}>
                  <span className={`land-${line.status} land-shapes`}>{(parts.length ? parts : [[]]).map((part, index) => (
                    <svg key={index} width={room} height={room} viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`} aria-hidden="true">
                      {part.length > 0 && <polygon points={part.map(([x, y]) => `${x},${-y}`).join(" ")} className="whole" />}
                      {index === 0 && side > 0 && <rect x={-side / 2} y={-side / 2} width={side} height={side} className="share" />}
                    </svg>
                  ))}</span>
                  <b>{line.label}</b>
                  {line.nowPlots.length > 0 && line.oldPlots.length > 0 && <small>→ {line.nowPlots.join(", ")}</small>}
                  {line.dismil && <small>{formatDismil(line.dismil)} {t.dismil} · {formatLocalArea(line.dismil, pack.katthaDismil)}</small>}
                  <small><em className={`land-dot land-${line.status}`} /> {t.status[line.status]}</small>
                  {!rings.length && <small>{t.accountMissing}</small>}
                </button></li>
              );
            })}</ul>
          </div>
        );
      })}
    </section>
  );
}
