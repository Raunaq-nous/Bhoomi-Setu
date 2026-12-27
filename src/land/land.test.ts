import { describe, expect, it } from "vitest";
import { examplePack } from "@/land/example-pack";
import { landCopy } from "@/land/copy";
import { IMAGERY_PROTOCOL, loadImageryTile, readWaybackReleases, sharpen } from "@/land/imagery";
import { areaDismil, distanceMetres, formatLocalArea, readKmlPolygons, sidesCross, sideLengths, toKml, toLocalArea, wayTo } from "@/land/measure";
import { readLandPack, type LandCase, type Position } from "@/land/pack";
import { caseIsDue, compareAreas, endOfPartialDate, eventsForParcel, filterParcels, recordOn } from "@/land/records";

const json = (change: (pack: typeof examplePack) => void = () => undefined) => {
  const pack = structuredClone(examplePack);
  change(pack);
  return JSON.stringify(pack);
};
const square: Position[] = [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001]];

describe("land pack", () => {
  it("opens a saved copy unchanged", () => {
    expect(readLandPack(json())).toEqual({ ok: true, pack: examplePack });
  });
  it("refuses a fact without a source and a source that is not listed", () => {
    expect(readLandPack(json((pack) => { pack.parcels[0].areas[0].sourceIds = []; }))).toMatchObject({ ok: false, reason: "invalid" });
    const missing = readLandPack(json((pack) => { pack.events[0].sourceIds = ["nowhere"]; }));
    expect(missing.ok ? [] : missing.problems).toContainEqual(expect.stringContaining('"nowhere"'));
  });
  it("refuses a survey outline whose source is not listed", () => {
    const withSurvey = (id: string) => readLandPack(json((pack) => { pack.shapes[0].survey = { note: "Traced from the sheet.", sourceIds: [id] }; }));
    expect(withSurvey(examplePack.sources[0].id).ok).toBe(true);
    expect(withSurvey("missing").ok).toBe(false);
  });
  it("refuses unknown plots, doubled ids and unsafe links", () => {
    expect(readLandPack(json((pack) => { pack.cases[0].parcelIds = ["nowhere"]; })).ok).toBe(false);
    expect(readLandPack(json((pack) => { pack.parcels[1].id = pack.parcels[0].id; })).ok).toBe(false);
    expect(readLandPack(json((pack) => { pack.sources[0].url = "javascript:alert(1)"; })).ok).toBe(false);
  });
  it("refuses a file with an Aadhaar-like number but accepts longer official numbers", () => {
    expect(readLandPack(json((pack) => { pack.about.push("ID 2345 6789 0123"); }))).toMatchObject({ reason: "aadhaar" });
    expect(readLandPack(json((pack) => { pack.about.push("Receipt BR1234567890123"); })).ok).toBe(true);
    expect(readLandPack(json((pack) => { pack.cases[0].number = "BR234567890123"; })).ok).toBe(true);
  });
  it("reports a file that is not JSON", () => {
    expect(readLandPack("hello")).toMatchObject({ reason: "not-json" });
  });
});

describe("measuring", () => {
  it("measures a square near the equator", () => {
    expect(distanceMetres([0, 0], [0, 1])).toBeCloseTo(111195, -1);
    expect(areaDismil(square)).toBeGreaterThan(304);
    expect(areaDismil(square)).toBeLessThan(307);
    expect(sideLengths(square)).toHaveLength(4);
    expect(sideLengths(square.slice(0, 2))).toHaveLength(1);
  });
  it("converts to bigha, kattha and dhur without 20 dhur left over", () => {
    expect(toLocalArea(100, 5)).toEqual({ bigha: 1, kattha: 0, dhur: 0 });
    expect(toLocalArea(99.999, 5)).toEqual({ bigha: 1, kattha: 0, dhur: 0 });
    expect(formatLocalArea(5.25, 5)).toBe("0-1-1");
  });
  it("finds sides that cross", () => {
    expect(sidesCross(square)).toBe(false);
    expect(sidesCross([square[0], square[2], square[1], square[3]])).toBe(true);
  });
  it("writes KML that reads back as the same boundary, and escapes names", () => {
    const kml = toKml(examplePack, [{ id: "x", name: "A & <B>", corners: square, method: "drawn", savedAt: "2026" }]);
    expect(kml).not.toContain("<B>");
    expect(readKmlPolygons(kml)).toEqual([square]);
    expect(readKmlPolygons("<kml/>")).toEqual([]);
  });
});

describe("records", () => {
  it("reads partial dates to the end of the period", () => {
    expect(endOfPartialDate("1982")).toBe("1982-12-31");
    expect(endOfPartialDate("2024-02")).toBe("2024-02-29");
  });
  it("says what the papers show on a given day", () => {
    expect(eventsForParcel(examplePack.events, "demo-102").map((event) => event.id)).toEqual(["e2", "e3"]);
    expect(recordOn(examplePack.events, "demo-102", "1990-01-01")).toEqual({ latest: undefined, holder: undefined });
    expect(recordOn(examplePack.events, "demo-102", "2000-01-01").holder?.name).toBe("Demo Meera");
    expect(recordOn(examplePack.events, "demo-102", "2010-01-01").latest?.id).toBe("e3");
  });
  it("compares declared and recorded area", () => {
    expect(compareAreas(examplePack.parcels[0]).result).toBe("over");
    expect(compareAreas(examplePack.parcels[1]).result).toBe("part");
    expect(compareAreas(examplePack.parcels[2]).result).toBe("none");
  });
  it("asks for a case check when none was made, a date has passed, or a month has gone by", () => {
    const item: LandCase = { ...examplePack.cases[0], nextDate: undefined, checks: [] };
    expect(caseIsDue(item, "2026-01-10")).toBe(true);
    const checked: LandCase = { ...item, checks: [{ date: "2026-01-01", result: "Listed", nextDate: "2026-01-20" }] };
    expect(caseIsDue(checked, "2026-01-10")).toBe(false);
    expect(caseIsDue(checked, "2026-01-20")).toBe(true);
    expect(caseIsDue({ ...item, checks: [{ date: "2026-01-01", result: "Listed" }] }, "2026-02-15")).toBe(true);
    expect(caseIsDue({ ...item, closed: true }, "2026-01-10")).toBe(false);
  });
  it("filters by every word, place and status", () => {
    const ids = (search: string, status: "" | "unclear" = "") => filterParcels(examplePack, { search, placeId: "", status }).map((item) => item.id);
    expect(ids("asha 101")).toEqual(["demo-101"]);
    expect(ids("नमकपुर")).toHaveLength(3);
    expect(ids("", "unclear")).toEqual(["demo-old-51"]);
    const statuses = filterParcels(examplePack, { search: "", placeId: "", status: "" }).map((item) => item.status);
    expect(statuses.lastIndexOf("held")).toBeLessThan(statuses.findIndex((status) => status !== "held"));
  });
});

describe("imagery and labels", () => {
  it("lets the map fall back when a close-up picture is missing, and reports an outage", async () => {
    const blocked = (() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch;
    const { signal } = new AbortController();
    await expect(loadImageryTile(`${IMAGERY_PROTOCOL}://host/tile/10/18/5/6`, signal, blocked)).rejects.toMatchObject({ status: 404 });
    await expect(loadImageryTile(`${IMAGERY_PROTOCOL}://host/tile/18/5/6?blankTile=false`, signal, blocked)).rejects.toMatchObject({ status: 404 });
    await expect(loadImageryTile(`${IMAGERY_PROTOCOL}://host/tile/10/7/5/6`, signal, blocked)).rejects.toMatchObject({ status: 0 });
  });
  it("sorts dated releases and drops entries from other hosts", () => {
    const tiles = "https://wayback.maptiles.arcgis.com/tile/1/{level}/{row}/{col}";
    expect(readWaybackReleases({ 2: { itemTitle: "World Imagery (Wayback 2020-01-02)", itemURL: tiles }, 1: { itemTitle: "World Imagery (Wayback 2014-02-20)", itemURL: tiles }, 3: { itemTitle: "World Imagery (Wayback 2021-01-02)", itemURL: "https://example.com/{level}" } }).map((item) => [item.date, item.tiles.slice(-11)])).toEqual([["2014-02-20", "{z}/{y}/{x}"], ["2020-01-02", "{z}/{y}/{x}"]]);
    expect(readWaybackReleases(null)).toEqual([]);
  });
  it("has text for every label in both languages", () => {
    const keys = (value: object, path = ""): string[] => Object.entries(value).flatMap(([key, item]) => (typeof item === "object" ? keys(item, `${path}${key}.`) : `${path}${key}`));
    expect(keys(landCopy.hi)).toEqual(keys(landCopy.en));
  });
});

describe("finding the way and seeing clearly", () => {
  it("gives the distance and direction from the house", () => {
    expect(wayTo([69.7, 23.9], [69.7, 23.91])).toMatchObject({ quarter: 0 });
    expect(wayTo([69.7, 23.9], [69.7, 23.91]).metres).toBeCloseTo(1105.7, 0);
    expect(wayTo([69.7, 23.9], [69.69, 23.9]).quarter).toBe(6);
    expect(wayTo([69.7, 23.9], [69.71, 23.891]).quarter).toBe(3);
  });
  it("sharpens an edge, leaves flat ground alone and keeps the picture's size", () => {
    const grey = (values: number[]) => new Uint8ClampedArray(values.flatMap((value) => [value, value, value, 255]));
    const flat = grey(Array(9).fill(120));
    expect(sharpen(flat, 3, 3)).toEqual(flat);
    const edge = sharpen(grey([100, 100, 150, 150, 100, 100, 150, 150]), 4, 2);
    expect(edge).toHaveLength(32);
    expect(edge[4]).toBeLessThan(100);
    expect(edge[8]).toBeGreaterThan(150);
    expect(edge[7]).toBe(255);
  });
});
