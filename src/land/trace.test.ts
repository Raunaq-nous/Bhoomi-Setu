import { describe, expect, it } from "vitest";
import { examplePack } from "@/land/example-pack";
import { linesOf, type Line } from "@/land/highlights";
import { traceOf } from "@/land/trace";

const lines = linesOf(examplePack, "asha");
const verdict = (change: Partial<Line>, pack = examplePack) => traceOf(pack, { ...lines[1], ...change }).verdict;

describe("following a line of a paper to the land", () => {
  it("joins the paper, the old plot, the new plot, the sale and the case", () => {
    const trace = traceOf(examplePack, lines[1]);
    expect(trace.verdict).toBe("agrees");
    expect(trace.divisions.map((item) => item.old)).toEqual(["145"]);
    expect(trace.news[0]).toMatchObject({ plot: "102", percent: 60, parcel: { khata: "DEMO-12" } });
    expect(trace.events.map((item) => item.id)).toEqual(["e2", "e3"]);
    expect(trace.cases.map((item) => item.id)).toEqual(["c1"]);
    expect(traceOf(examplePack, lines[0]).paper?.dismil).toBe(37.5);
  });
  it("tells apart the ways in which the maps do not support a paper", () => {
    expect(verdict({ nowPlots: ["101"] })).toBe("differs");
    const small = { ...examplePack, divisions: examplePack.divisions!.map((item) => ({ ...item, pieces: item.pieces.map((piece) => ({ ...piece, percent: piece.plot === "102" ? 1 : 99, dismil: piece.plot === "102" ? 3 : 330, inside: 100 })) })) };
    expect(verdict({ dismil: 3 }, small)).toBe("agrees");
    expect(verdict({ dismil: 300 })).toBe("too-big");
    expect(verdict({ dismil: 215 })).toBe("agrees");
    expect(verdict({ nowPlots: [] })).toBe("no-new");
    expect(verdict({ oldPlots: ["44"] })).toBe("no-map");
    expect(verdict({ parcel: { ...lines[1].parcel, plot: "Old 145" } })).toBe("from-maps");
    const blurred = { ...examplePack, divisions: examplePack.divisions!.map((item) => ({ ...item, pieces: item.pieces.map((piece) => ({ ...piece, plot: undefined })) })) };
    expect(verdict({}, blurred)).toBe("unclear");
  });
});
