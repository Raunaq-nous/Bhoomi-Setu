import { type Line, pieceParcel } from "@/land/highlights";
import type { Division, LandCase, LandEvent, LandFinding, LandPack, LandParcel } from "@/land/pack";

/**
 * agrees: the new plot on the paper lies on the old plot, and the share fits in it.
 * too-big: it lies there, but the share is larger than the part the two have in common.
 * differs: the maps put the old plot on other new plots.
 * from-maps: no paper gives the new number, so there is nothing to compare.
 * unclear: a number on the map could not be read, so the maps cannot say.
 * no-new: no new number is known. no-map: the old plot has no outline here.
 */
export const verdicts = ["differs", "too-big", "unclear", "no-new", "no-map", "from-maps", "agrees"] as const;
export type Verdict = (typeof verdicts)[number];

export type Trace = {
  line: Line;
  /** The paper's own wording for this line, such as its old khata. */
  paper?: LandParcel["areas"][number];
  divisions: Division[];
  /** Each new plot, how much of the old plot lies in it, and its khatiyan entry. */
  news: { plot: string; percent?: number; dismil?: number; /** Share of the new plot that lies in the old one. */ inside?: number; parcel?: LandParcel }[];
  verdict: Verdict;
  events: LandEvent[];
  cases: LandCase[];
  findings: LandFinding[];
};

const figures = (values: string[]) => values.flatMap((value) => value.match(/\d+/g) ?? []);
/** Under this share the overlap can come from the few feet the two maps are apart. */
const REAL_SHARE = 5;

export function traceOf(pack: LandPack, line: Line): Trace {
  const { parcel } = line;
  const olds = figures(line.oldPlots);
  const divisions = olds.flatMap((old) => (pack.divisions ?? []).find((item) => item.placeId === parcel.placeId && item.old === old) ?? []);
  const pieces = divisions.flatMap((division) => division.pieces);
  const news = figures(line.nowPlots).map((plot) => {
    const on = pieces.filter((piece) => piece.plot === plot);
    return { plot, ...(on.length ? { percent: on.reduce((sum, piece) => sum + piece.percent, 0), dismil: on.reduce((sum, piece) => sum + piece.dismil, 0), inside: on.reduce((sum, piece) => sum + (piece.inside ?? 0), 0) } : {}), parcel: pieceParcel(pack, parcel.placeId, plot) };
  });
  // A small new plot cut from a large old one is a small share of it, but lies wholly inside.
  const found = news.filter((item) => (item.percent ?? 0) >= REAL_SHARE || (item.inside ?? 0) >= 50);
  const shared = found.reduce((sum, item) => sum + (item.dismil ?? 0), 0);
  // A piece without one sure number might be the plot the paper names.
  const unread = pieces.some((piece) => (!piece.plot || piece.plot.includes("/")) && piece.percent >= REAL_SHARE);
  const verdict: Verdict = !news.length ? "no-new"
    : !olds.length || parcel.plot.startsWith("Old") ? "from-maps"
      : divisions.length < new Set(olds).size ? "no-map"
        : !found.length ? (unread ? "unclear" : "differs")
          : line.dismil && line.dismil > shared * 1.1 + 1 ? (unread ? "unclear" : "too-big") : "agrees";
  const ids = new Set([parcel.id, ...news.flatMap((item) => item.parcel?.id ?? [])]);
  const about = <T extends { parcelIds: string[] }>(items: T[]) => items.filter((item) => item.parcelIds.some((id) => ids.has(id)));
  const areas = parcel.areas.filter((item) => item.kind === "partition" && item.sourceIds.some((id) => line.sourceIds.includes(id)));
  const named = areas.filter((item) => line.oldPlots.some((old) => new RegExp(`(^|\\D)${old.replace(/[^\d/]/g, "")}(?!\\d)`).test(item.label)));
  const paper = named.find((item) => item.dismil === line.dismil) ?? named[0] ?? areas.find((item) => item.dismil === line.dismil);
  return { line, paper, divisions, news, verdict, events: about(pack.events), cases: about(pack.cases), findings: about(pack.findings).filter((item) => !item.settled) };
}
