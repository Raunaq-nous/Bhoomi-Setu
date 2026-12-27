import { describe, expect, it } from "vitest";
import { addTold, ask, carryOver, factsOf, parcelSpots, spotsFor } from "@/land/ask";
import { bundleDocuments, matchSources, packInZip, sortFiles, type NewDocument } from "@/land/documents";
import { examplePack } from "@/land/example-pack";
import { areaDismil } from "@/land/measure";
import { account, divisionsOf, highlightFeatures, inMetres, linesOf, neighbourFeatures, pieceColour, pieceFeatures, pointsOf, ringsOn, sheetFeatures, type MapKind } from "@/land/highlights";
import { readLandPack, type LandPack } from "@/land/pack";
import { linesToSend, readCitations, writeAnswer } from "@/land/written-answer";
import { readZip, writeZip } from "@/land/zip";

const facts = factsOf(examplePack);
const file = (name: string, body: string, type = "") => new File([body], name, { type });
const packWith = (files: { name: string; size?: number }[]): LandPack => ({ ...examplePack, sources: examplePack.sources.map((source, index) => (index === 0 ? { ...source, files } : source)) });
const collect = () => { const kept: NewDocument[] = []; return { kept, save: async (item: NewDocument) => { kept.push(item); } }; };

describe("asking", () => {
  it("finds a plot by its present and its old number, in either script, with sources on every line", () => {
    expect(ask(examplePack, facts, "plot 101").parcels.map((parcel) => parcel.id)).toEqual(["demo-101"]);
    expect(ask(examplePack, facts, "पुराना खेसरा १४५").parcels.map((parcel) => parcel.id)).toEqual(["demo-102"]);
    const found = ask(examplePack, facts, "102").facts;
    expect(found.length).toBeGreaterThan(3);
    expect(found.every((fact) => fact.sourceIds.length > 0)).toBe(true);
  });
  it("answers a question in words, and in Hindi written in Latin letters", () => {
    expect(ask(examplePack, facts, "is there any court case?").facts[0].id).toBe("c1");
    expect(ask(examplePack, facts, "mukadma").facts.map((fact) => fact.id)).toContain("c1");
    expect(ask(examplePack, facts, "zebra")).toMatchObject({ facts: [], parcels: [], spots: [] });
  });
  it("lists a whole khata without mistaking its number for a plot", () => {
    const pack = { ...examplePack, parcels: examplePack.parcels.map((parcel) => (parcel.khata ? { ...parcel, khata: "77" } : parcel)) };
    expect(ask(pack, factsOf(pack), "khata 77")).toMatchObject({ exact: true, numbers: [] });
    expect(ask(pack, factsOf(pack), "khata 77").parcels).toHaveLength(2);
  });
  it("finds printed numbers on the sheets, but not shortened ones", () => {
    expect(spotsFor(examplePack, "145", "cadastral")[0].position[0]).toBeCloseTo(69.8011, 6);
    expect(spotsFor(examplePack, "44")).toEqual([]);
    expect(parcelSpots(examplePack, examplePack.parcels[1], "revisional")).toHaveLength(1);
  });
  it("adds a told detail with its teller as the source, and carries it into a newer file", () => {
    const told = addTold(examplePack, "demo-101", "The well is ours.", "Demo Uncle", "2026-02-01");
    expect(readLandPack(JSON.stringify(told)).ok).toBe(true);
    expect(ask(told, factsOf(told), "well").facts[0].text).toContain("The well is ours.");
    const drawn = { ...told, shapes: [...told.shapes, { ...told.shapes[0], id: "mine" }], findings: told.findings.map((item, index) => (index ? item : { ...item, settled: { date: "2026-02-02", note: "Measured." } })) };
    const next = carryOver(drawn, examplePack);
    expect(next.parcels[0].notes.at(-1)?.text).toBe("The well is ours.");
    expect(next.shapes.map((shape) => shape.id)).toEqual(["s1", "mine"]);
    expect(next.findings[0].settled?.note).toBe("Measured.");
    expect(readLandPack(JSON.stringify(next)).ok).toBe(true);
    expect(carryOver(next, next).parcels[0].notes).toHaveLength(next.parcels[0].notes.length);
    const seen = { date: "2026-02-01", holder: "Demo Ravi", jamabandi: "7" };
    const checked = { ...examplePack, parcels: examplePack.parcels.map((parcel, index) => (index === 0 ? { ...parcel, register: [seen] } : parcel)) };
    expect(carryOver(checked, examplePack).parcels[0].register).toEqual([seen]);
    expect(carryOver(checked, checked).parcels[0].register).toEqual([seen]);
  });
  it("keeps land around the family's plots out of the family's total", () => {
    const [first, ...rest] = examplePack.highlights;
    const pack = { ...examplePack, highlights: [{ ...first, around: true }, ...rest] };
    expect(linesOf(pack, "all").some((line) => line.group.id === first.id)).toBe(false);
    expect(linesOf(pack, first.id)).toHaveLength(first.items.length);
  });
});

describe("written answer", () => {
  it("sends only the shown lines and the question, and checks the citations", async () => {
    const lines = linesToSend(examplePack, facts.slice(0, 3));
    let sent = "";
    const answer = await writeAnswer({ key: "k", model: "m", question: "Who?", lines }, async (_url, init) => { sent = String(init?.body); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Demo Asha [1], also [9]." }] } }] })); });
    expect(answer).toMatchObject({ cited: [1], unknown: [9] });
    expect(sent).toContain("Question: Who?");
    expect(sent).not.toContain(examplePack.cases[0].title);
    expect(readCitations("One [1, 2] and [2].", 2)).toMatchObject({ cited: [1, 2], unknown: [] });
    await expect(writeAnswer({ key: "k", model: "m", question: "Who?", lines }, async () => new Response(JSON.stringify({ error: { message: "bad key" } }), { status: 400 }))).rejects.toThrow("bad key");
  });
});

const words = { oldShort: "old", newShort: "new" };
describe("highlights and sheets", () => {
  it("shows both numbers of a plot and marks one that no paper gives", () => {
    const line = linesOf(examplePack, "all").find((item) => item.parcelId === "demo-101")!;
    const other = (item: typeof line, map: MapKind) => highlightFeatures([item], map, words).features.find((feature) => feature.geometry.type === "Point")?.properties;
    expect(other(line, "revisional")).toMatchObject({ label: "101", other: "old 44" });
    expect(other(line, "satellite")).toMatchObject({ label: "101", other: "old 44" });
    expect(other(line, "cadastral")).toMatchObject({ label: "44", other: "new 101" });
    const unknown = { ...line, oldPlots: [], parcel: { ...line.parcel, oldPlots: [], oldOnMaps: [{ plot: "44", percent: 92 }, { plot: "45", percent: 8 }] } };
    expect(other(unknown, "revisional")).toMatchObject({ label: "101", other: "old ≈44" });
  });
  it("puts the old plot around the chosen one when both maps are on", () => {
    const lines = linesOf(examplePack, "all");
    const before = (id?: string) => highlightFeatures(lines, "both", words, id).features.filter((feature) => feature.properties?.before).length;
    expect(before()).toBe(0);
    expect(before("demo-101")).toBe(1);
    expect(pointsOf(examplePack, "demo-101", "both")).toEqual(pointsOf(examplePack, "demo-101", "revisional"));
  });
  it("divides an old plot into parts that cover the same land", () => {
    const parcel = examplePack.parcels.find((item) => item.id === "demo-102")!;
    const [division] = divisionsOf(examplePack, parcel);
    expect(division.old).toBe("145");
    expect(areaDismil(division.ring)).toBeCloseTo(division.dismil, 0);
    expect(division.pieces.reduce((sum, piece) => sum + areaDismil(piece.ring), 0)).toBeCloseTo(areaDismil(division.ring), 3);
    const features = pieceFeatures(examplePack, [division]);
    expect(features.filter((item) => item.properties?.piece).map((item) => [item.properties?.parcelId, item.properties?.colour])).toEqual([["demo-102", pieceColour(0)], ["", pieceColour(1)]]);
    expect(features.at(-1)?.properties?.before).toBe(true);
    expect(divisionsOf(examplePack, examplePack.parcels[0])).toEqual([]);
    expect(divisionsOf(examplePack, { ...parcel, oldPlots: [], oldOnMaps: [{ plot: "145", percent: 90 }] })).toHaveLength(1);
  });
  it("draws added boundaries only when asked", () => {
    const sheet = { ...examplePack.sheets[1], added: [[0, 0, 10, 0]] };
    expect(sheetFeatures([sheet]).lines.features).toHaveLength(1);
    expect(sheetFeatures([sheet], true).lines.features.map((item) => item.properties?.survey)).toEqual(["revisional", "added"]);
  });
  it("writes each neighbour on its own side of the plot", () => {
    const side = { north: "North", south: "South", east: "East", west: "West" };
    const parcel = examplePack.parcels[0];
    const points = pointsOf(examplePack, parcel.id, "revisional");
    const names = neighbourFeatures(parcel, points, side);
    expect(names.map((item) => item.properties?.label)).toEqual(["North: Demo Road", "South: Demo Meera", "East: Pond", "West: Demo Kiran"]);
    const at = (index: number) => (names[index].geometry as GeoJSON.Point).coordinates;
    expect(at(0)[1]).toBeGreaterThan(Math.max(...points.map(([, y]) => y)));
    expect(at(3)[0]).toBeLessThan(Math.min(...points.map(([x]) => x)));
    expect(neighbourFeatures({ ...parcel, boundaries: [] }, points, side)).toEqual([]);
  });
  it("keeps the starting place the person chose when a newer file is opened", () => {
    const mine = { ...examplePack, home: { name: "My gate", position: [69.8, 23.95] as [number, number], chosen: true } };
    expect(carryOver(mine, examplePack).home?.name).toBe("My gate");
    expect(carryOver(examplePack, { ...examplePack, home: undefined }).home).toEqual(examplePack.home);
    expect(carryOver({ ...mine, home: { ...mine.home, chosen: undefined } }, examplePack).home).toEqual(examplePack.home);
  });
  it("shows each survey's own outline and counts every line, also those on no map", () => {
    const lines = linesOf(examplePack, "all");
    expect(account(lines)).toMatchObject({ total: 3, old: 2, now: 2 });
    expect(account(lines).missing.map((line) => line.label)).toEqual(["Old 51"]);
    expect(ringsOn(lines[0], "cadastral")).not.toEqual(ringsOn(lines[0], "revisional"));
    const labels = highlightFeatures(lines, "cadastral", words).features.filter((item) => item.geometry.type === "Point").map((item) => item.properties?.label);
    expect(labels).toEqual(["44", "145"]);
    const borrowed = highlightFeatures([{ ...lines[0], old: [] }], "cadastral", words).features;
    expect(borrowed.map((item) => [item.properties?.own, item.properties?.label])).toEqual([[false, undefined], [false, "new 101"]].map(([own, label], index) => (index ? [undefined, label] : [own, label])));
  });
  it("places sheet lines on the ground and measures in metres", () => {
    const { lines } = sheetFeatures([examplePack.sheets[0]]);
    expect((lines.features[0].geometry as GeoJSON.MultiLineString).coordinates[0]).toEqual([[69.799, 23.9496], [69.802, 23.9496]]);
    const [west, east] = inMetres([[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001]]);
    expect(east[0] - west[0]).toBeCloseTo(111.3, 0);
  });
  it("refuses a highlight on a plot that is not listed", () => {
    const pack = structuredClone(examplePack);
    pack.highlights[0].items[0].parcelId = "nowhere";
    expect(readLandPack(JSON.stringify(pack)).ok).toBe(false);
  });
});

describe("papers", () => {
  it("matches by name and size, also after Drive renames a file", () => {
    const { sources } = packWith([{ name: "Demo: khata.pdf", size: 4 }]);
    expect(matchSources(sources, "Demo_ khata (1).pdf", 4).listed).toEqual(["khatiyan"]);
    expect(matchSources(sources, "Demo_ khata.pdf", 5).listed).toEqual([]);
  });
  it("keeps listed papers from a ZIP, names the rest, and does not add twice", async () => {
    const pack = packWith([{ name: "khata.pdf", size: 4 }]);
    const zip = new File([await writeZip([{ path: "a/khata.pdf", blob: new Blob(["1234"]) }, { path: "a/identity.jpg", blob: new Blob(["x"]) }])], "papers.zip");
    const { kept, save } = collect();
    expect(await sortFiles([zip], pack, [], "2026-02-01", undefined, save)).toMatchObject({ added: 1, unlisted: ["identity.jpg"], failed: [] });
    expect(kept[0].entry).toMatchObject({ sourceIds: ["khatiyan"], type: "application/pdf" });
    expect(await sortFiles([zip], pack, kept.map((item) => item.entry), "2026-02-01", undefined, save)).toMatchObject({ added: 0, already: 1 });
  });
  it("stops when the device is full instead of reporting a bad file", async () => {
    await expect(sortFiles([file("own.pdf", "abc")], examplePack, [], "2026-02-01", undefined, async () => { throw new Error("full"); })).rejects.toThrow("full");
  });
  it("carries the land file and every paper to another device in one ZIP", async () => {
    const { kept, save } = collect();
    await sortFiles([file("own note.pdf", "abc")], examplePack, [], "2026-02-01", "demo-101", save);
    const zip = new File([await bundleDocuments(kept.map((item) => item.entry), async () => kept[0].file, examplePack)], "all.zip");
    const opened = readLandPack((await packInZip(zip))!);
    expect(opened).toEqual({ ok: true, pack: examplePack });
    const other = collect();
    expect(await sortFiles([zip], examplePack, [], "2026-03-01", undefined, other.save)).toMatchObject({ added: 1, unlisted: [] });
    expect(other.kept[0].entry).toEqual(kept[0].entry);
    expect(await other.kept[0].file.text()).toBe("abc");
  });
  it("refuses a file that is not a ZIP", async () => { await expect(readZip(new Blob(["nothing here"]))).rejects.toThrow(); });
});
