"use client";

import { Sources } from "@/components/land/parcel-detail";
import { pieceColour, pieceParcel } from "@/land/highlights";
import { formatDismil } from "@/land/measure";
import type { Division, LandPack, LandParcel, Position } from "@/land/pack";
import type { LandCopy } from "@/land/copy";

/** What the later survey made of each old plot: the same ground, part by part, with areas that add up. */
export function Divided({ pack, divisions, parcel, t, shown, onShow, onSelect }: { pack: LandPack; divisions: Division[]; parcel: LandParcel; t: LandCopy; shown: boolean; onShow: (ring: Position[]) => void; onSelect: (id: string) => void }) {
  return (
    <section className="land-divided">
      <h3>{t.dividedTitle}</h3>
      {divisions.map((division) => {
        const sum = division.pieces.reduce((total, piece) => total + piece.dismil, 0);
        const rest = division.dismil - sum;
        return (
          <div key={division.old}>
            <p><b>{t.oldPlot} {division.old}</b> · {formatDismil(division.dismil)} {t.dismil} · {division.pieces.length > 1 ? `${division.pieces.length} ${t.dividedParts}` : t.dividedWhole}</p>
            <div className="land-table"><table>
              <thead><tr><th>{t.newShort} {t.plot}</th><th>{t.dividedShare}</th><th>{t.dismil}</th></tr></thead>
              <tbody>
                {division.pieces.map((piece, index) => {
                  const mine = pieceParcel(pack, division.placeId, piece.plot);
                  return (
                    <tr key={index}>
                      <td><i className="land-swatch" style={{ background: pieceColour(index) }} /> {mine ? <button type="button" className="land-link" aria-current={mine.id === parcel.id} onClick={() => onSelect(mine.id)}><b>{piece.plot}</b></button> : piece.plot ?? t.dividedUnread}{mine && <small>{t.status[mine.status]}</small>}{(piece.inside ?? 100) < 85 && <small>{t.dividedCrosses}</small>}</td>
                      <td>{piece.percent}%</td>
                      <td>{formatDismil(piece.dismil)}</td>
                    </tr>
                  );
                })}
                {rest > 0.01 && <tr><td>{t.dividedStrips}</td><td>{Math.round((rest / division.dismil) * 100)}%</td><td>{formatDismil(rest)}</td></tr>}
                <tr><th>{t.dividedTotal}</th><td>100%</td><td><b>{formatDismil(division.dismil)}</b></td></tr>
              </tbody>
            </table></div>
            <Sources pack={pack} ids={division.sourceIds} t={t} />
            {!shown && <div className="land-actions"><button type="button" className="chip" onClick={() => onShow(division.ring)}>{t.dividedShow}</button></div>}
          </div>
        );
      })}
      <p className="land-muted">{t.dividedHelp}</p>
    </section>
  );
}
