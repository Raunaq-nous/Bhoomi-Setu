import { describe, expect, it } from "vitest";
import { addTold } from "@/land/ask";
import type { LandDocument } from "@/land/documents";
import { basesIn, openDrive, partOfDrive, SignedOut, type Drive, type DriveFile } from "@/land/drive";
import { examplePack } from "@/land/example-pack";
import { fitView, fromWorld, toWorld } from "@/land/flat-view";
import { readLandPack, type LandPack } from "@/land/pack";
import { fetchPaper, printOf, syncOnce, UnreadableDrive, type Shelf, type SyncMark } from "@/land/sync";

const pack: LandPack = { ...examplePack, invented: false };

function fakeDrive() {
  const files = new Map<string, DriveFile & { body: string }>();
  let next = 0;
  const drive: Drive = {
    list: async () => [...files.values()].map((file) => ({ id: file.id, name: file.name, md5: file.md5, role: file.role, paperId: file.paperId, base: file.base })),
    read: async (id) => new Blob([files.get(id)!.body]),
    write: async ({ fileId, name, role, paperId, base, body }) => { const contents = await body.text(); const file = { id: fileId ?? `f${++next}`, name, role, paperId, base, md5: await printOf(contents), body: contents }; files.set(file.id, file); return file; },
    trash: async (id) => { files.delete(id); },
    account: async () => "demo@example.com",
  };
  return { drive, files, role: (role: string) => [...files.values()].filter((file) => file.role === role) };
}

function device(start?: LandPack) {
  const state = { pack: start && JSON.stringify(start), mark: { deleted: [] } as SyncMark, entries: new Map<string, LandDocument>(), files: new Map<string, Blob>() };
  const shelf: Shelf = {
    pack: async () => state.pack,
    swapPack: async (before, after) => { if (state.pack !== before) return false; state.pack = after; return true; },
    documents: async () => [...state.entries.values()],
    file: async (id) => state.files.get(id),
    put: async ({ entry, file }) => { state.entries.set(entry.id, entry); state.files.set(entry.id, file); },
    putEntry: async (entry) => { state.entries.set(entry.id, entry); },
    drop: async (id) => { state.entries.delete(id); state.files.delete(id); },
    mark: async () => state.mark,
    setMark: async (change) => { state.mark = change(state.mark); },
  };
  return {
    state, shelf, read: () => JSON.parse(state.pack!) as LandPack,
    edit: (change: (old: LandPack) => LandPack) => { state.pack = JSON.stringify(change(JSON.parse(state.pack!))); },
    remove: (id: string) => { state.entries.delete(id); state.files.delete(id); state.mark.deleted.push(id); },
    add: (id: string, extra: Partial<LandDocument> = {}) => { state.entries.set(id, { id, name: `${id}.jpg`, type: "image/jpeg", size: 3, addedOn: "2026-01-01", sourceIds: [], parcelIds: [], ...extra }); state.files.set(id, new Blob([`body of ${extra.name ?? id}`])); },
  };
}

describe("one land file on every device", () => {
  it("gives a new device the land, the list and any paper on request", async () => {
    const { drive } = fakeDrive();
    const phone = device(pack);
    phone.add("p1", { photo: { note: "East side", position: [69.8, 23.9] } });
    expect(await syncOnce(drive, phone.shelf)).toMatchObject({ sent: 1, pack: false });
    const tablet = device();
    expect(await syncOnce(drive, tablet.shelf)).toMatchObject({ pack: true, papers: true });
    expect(tablet.read()).toEqual(phone.read());
    expect(tablet.state.entries.get("p1")).toEqual(phone.state.entries.get("p1"));
    expect(await (await fetchPaper(drive, "p1"))!.text()).toBe("body of p1");
  });
  it("writes nothing when nothing changed", async () => {
    const { drive } = fakeDrive();
    const phone = device(pack); phone.add("p1");
    await syncOnce(drive, phone.shelf);
    const tablet = device();
    await syncOnce(drive, tablet.shelf);
    const quiet: Drive = { ...drive, write: async () => { throw new Error("wrote"); }, trash: async () => { throw new Error("trashed"); } };
    expect(await syncOnce(quiet, phone.shelf)).toEqual({ pack: false, papers: false, again: false, sent: 0 });
    expect(await syncOnce(quiet, tablet.shelf)).toEqual({ pack: false, papers: false, again: false, sent: 0 });
  });
  it("keeps what each device added while they were apart, even by the same person on the same day", async () => {
    const { drive } = fakeDrive();
    const phone = device(addTold(pack, "demo-101", "First note.", "Demo Uncle", "2026-02-01"));
    const tablet = device();
    await syncOnce(drive, phone.shelf); await syncOnce(drive, tablet.shelf);
    phone.edit((old) => addTold(old, "demo-101", "The well is ours.", "Demo Uncle", "2026-02-01"));
    tablet.edit((old) => ({ ...addTold(old, "demo-101", "The path is shared.", "Demo Uncle", "2026-02-01"), shapes: [...old.shapes, { ...old.shapes[0], id: "drawn" }] }));
    await syncOnce(drive, phone.shelf); await syncOnce(drive, tablet.shelf); await syncOnce(drive, phone.shelf);
    const notes = phone.read().parcels[0].notes.map((note) => note.text);
    expect(notes).toEqual(expect.arrayContaining(["First note.", "The well is ours.", "The path is shared."]));
    expect(notes.filter((note) => note === "First note.")).toHaveLength(1);
    expect(phone.read().shapes.map((shape) => shape.id)).toContain("drawn");
    expect(tablet.read()).toEqual(phone.read());
  });
  it("takes a later-prepared land file and keeps additions to the older one", async () => {
    const { drive } = fakeDrive();
    const phone = device(pack);
    await syncOnce(drive, phone.shelf);
    phone.edit((old) => addTold(old, "demo-101", "Kept.", "Demo Aunt", "2026-02-01"));
    await syncOnce(drive, phone.shelf);
    const laptop = device({ ...pack, preparedOn: "2099-01-01" });
    await syncOnce(drive, laptop.shelf); await syncOnce(drive, phone.shelf);
    expect(phone.read().preparedOn).toBe("2099-01-01");
    expect(phone.read().parcels[0].notes.map((note) => note.text)).toContain("Kept.");
  });
  it("does not double papers when the same ZIP was opened on two devices", async () => {
    const { drive, role } = fakeDrive();
    const phone = device(pack); phone.add("a", { name: "khata.pdf", sourceIds: ["khatiyan"] });
    const tablet = device(pack); tablet.add("b", { name: "khata.pdf", sourceIds: ["khatiyan"] });
    await syncOnce(drive, phone.shelf); await syncOnce(drive, tablet.shelf);
    expect([...tablet.state.entries.keys()]).toEqual(["a"]);
    expect(await tablet.state.files.get("a")!.text()).toBe("body of khata.pdf");
    expect(role("paper")).toHaveLength(1);
  });
  it("carries deletions and the newest note to the other device", async () => {
    const { drive, role } = fakeDrive();
    const phone = device(pack); phone.add("gone"); phone.add("kept", { photo: { note: "old" } });
    const tablet = device();
    await syncOnce(drive, phone.shelf); await syncOnce(drive, tablet.shelf);
    phone.remove("gone");
    tablet.state.entries.set("kept", { ...tablet.state.entries.get("kept")!, changedAt: 5, photo: { note: "new" } });
    await syncOnce(drive, phone.shelf); await syncOnce(drive, tablet.shelf); await syncOnce(drive, phone.shelf);
    expect([...tablet.state.entries.keys()]).toEqual(["kept"]);
    expect(phone.state.entries.get("kept")!.photo!.note).toBe("new");
    expect(role("paper").map((file) => file.paperId)).toEqual(["kept"]);
  });
  it("continues after a broken connection without naming papers that were not sent", async () => {
    const { drive, role } = fakeDrive();
    const phone = device(pack); phone.add("p1"); phone.add("p2");
    let left = 2;
    const weak: Drive = { ...drive, write: async (file) => { if (left-- <= 0) throw new Error("offline"); return drive.write(file); } };
    await expect(syncOnce(weak, phone.shelf)).rejects.toThrow("offline");
    expect(role("list")).toHaveLength(0);
    expect(await syncOnce(drive, phone.shelf)).toMatchObject({ sent: 1 });
    expect(role("paper")).toHaveLength(2);
  });
  it("tries again instead of overwriting an edit made during the sync", async () => {
    const { drive } = fakeDrive();
    const phone = device(pack), tablet = device();
    await syncOnce(drive, phone.shelf); await syncOnce(drive, tablet.shelf);
    phone.edit((old) => addTold(old, "demo-101", "From the phone.", "Demo Uncle", "2026-02-01"));
    await syncOnce(drive, phone.shelf);
    const slow: Drive = { ...drive, read: async (id) => { const file = await drive.read(id); if (!tablet.state.pack!.includes("Just now.")) tablet.edit((old) => addTold(old, "demo-102", "Just now.", "Demo Aunt", "2026-02-01")); return file; } };
    expect((await syncOnce(slow, tablet.shelf)).again).toBe(true);
    expect((await syncOnce(slow, tablet.shelf)).again).toBe(false);
    expect(tablet.state.pack).toContain("From the phone.");
    expect(tablet.state.pack).toContain("Just now.");
  });
  it("changes nothing when the file in Drive is damaged", async () => {
    const { drive, files, role } = fakeDrive();
    const phone = device(pack); await syncOnce(drive, phone.shelf);
    const land = role("land")[0]; files.set(land.id, { ...land, body: "broken", md5: "x" });
    const before = phone.state.pack;
    await expect(syncOnce(drive, phone.shelf)).rejects.toBeInstanceOf(UnreadableDrive);
    expect(phone.state.pack).toBe(before);
    expect(role("land")[0].body).toBe("broken");
  });
});

describe("several databases in one Drive", () => {
  const second: LandPack = { ...pack, database: "demo-check", title: "Demo check", preparedOn: "2099-01-01" };
  it("keeps each one apart and brings both to a new device", async () => {
    const { drive } = fakeDrive();
    const first = device(pack), check = device(second);
    first.add("p1"); check.add("p2");
    await syncOnce(partOfDrive(drive), first.shelf);
    await syncOnce(partOfDrive(drive, "demo-check"), check.shelf);
    expect(await syncOnce(partOfDrive(drive), first.shelf)).toEqual({ pack: false, papers: false, again: false, sent: 0 });
    expect(first.read()).toEqual(pack);
    expect(basesIn(await drive.list())).toEqual(["demo-check"]);
    const newFirst = device(), newCheck = device();
    await syncOnce(partOfDrive(drive), newFirst.shelf);
    await syncOnce(partOfDrive(drive, "demo-check", await drive.list()), newCheck.shelf);
    expect(newFirst.read().title).toBe(pack.title); expect([...newFirst.state.entries.keys()]).toEqual(["p1"]);
    expect(newCheck.read().title).toBe("Demo check"); expect([...newCheck.state.entries.keys()]).toEqual(["p2"]);
    expect(await (await fetchPaper(partOfDrive(drive, "demo-check"), "p2"))!.text()).toBe("body of p2");
    expect(await fetchPaper(partOfDrive(drive), "p2")).toBeUndefined();
  });
  it("gives the later ones roles that the first version of the app does not ask for", async () => {
    const { drive, role } = fakeDrive();
    await syncOnce(partOfDrive(drive, "demo-check"), device(second).shelf);
    expect(role("land")).toHaveLength(0);
    expect(role("base-land").map((file) => file.name)).toEqual(["demo-check.landpack.json"]);
  });
});

describe("where a fact came from", () => {
  const web = { id: "site", title: "Demo map site", kind: "Web page", reading: "read" as const, files: [], partOf: "khatiyan", web: { address: "https://example.com/", openedOn: "2026-01-02", took: "One plot number." } };
  const read = (change: Partial<LandPack>) => readLandPack(JSON.stringify({ ...pack, sources: [...pack.sources, web], ...change }));
  it("accepts steps, web pages and checks that name a listed source", () => {
    const item = pack.highlights[0];
    expect(read({ database: "demo-check", method: [{ title: "Numbers", did: "Read.", result: "Three.", sourceIds: ["site"] }], highlights: [{ ...item, items: [{ ...item.items[0], checks: [{ step: "Area", found: "Same.", result: "agrees", sourceIds: ["site"] }] }] }] }).ok).toBe(true);
  });
  it("refuses a step, a check or a page that names an unknown source", () => {
    const item = pack.highlights[0];
    expect(read({ method: [{ title: "Numbers", did: "Read.", result: "Three.", sourceIds: ["nowhere"] }] }).ok).toBe(false);
    expect(read({ highlights: [{ ...item, items: [{ ...item.items[0], checks: [{ step: "Area", found: "Same.", result: "agrees", sourceIds: ["nowhere"] }] }] }] }).ok).toBe(false);
    expect(read({ sources: [...pack.sources, { ...web, partOf: "nowhere" }] }).ok).toBe(false);
    expect(read({ database: "Not a name" }).ok).toBe(false);
  });
});

describe("reopening a saved file", () => {
  it("does not take an id made of digits for an Aadhaar number", () => {
    const withId = (id: string) => JSON.stringify({ ...pack, shapes: [{ ...pack.shapes[0], id }] });
    expect(readLandPack(withId("a1b2c3d4-0000-4000-8000-234567890123")).ok).toBe(true);
    expect(readLandPack(withId("2345 6789 0123"))).toMatchObject({ ok: false, reason: "aadhaar" });
  });
});

describe("talking to Google Drive", () => {
  const made = (calls: { url: string; init: RequestInit }[], answer: (url: string) => Response) => openDrive(async () => ({ token: "abc" }), async (url, init) => { calls.push({ url: String(url), init: init! }); return answer(String(url)); });
  const file = () => new Response(JSON.stringify({ id: "1", name: "a", md5Checksum: "m", appProperties: { bhoomi: "paper", paper: "p" } }));
  it("puts new files in its own folder and sends large ones in two steps", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const drive = made(calls, (url) => (url.includes("uploadType=resumable") ? new Response("{}", { headers: { location: "https://upload.example/1" } }) : url.includes("/files?q=") ? new Response(JSON.stringify({ files: [{ id: "folder" }] })) : file()));
    expect(await drive.write({ name: "a.pdf", role: "paper", paperId: "p", body: new Blob(["x"], { type: "application/pdf" }) })).toEqual({ id: "1", name: "a", md5: "m", role: "paper", paperId: "p" });
    expect(await (calls[1].init.body as Blob).text()).toContain('"parents":["folder"]');
    await drive.write({ name: "b.pdf", role: "paper", body: new Blob([new Uint8Array(5_000_001)]) });
    expect(calls.at(-1)).toMatchObject({ url: "https://upload.example/1", init: { method: "PUT" } });
    expect(new Headers(calls[0].init.headers).get("authorization")).toBe("Bearer abc");
  });
  it("says when the sign-in has ended, and passes on Google's reason otherwise", async () => {
    await expect(made([], () => new Response("{}", { status: 401 })).list()).rejects.toBeInstanceOf(SignedOut);
    await expect(made([], () => new Response(JSON.stringify({ error: { message: "Storage is full" } }), { status: 403 })).read("1")).rejects.toThrow("Storage is full");
  });
});

describe("the plain map", () => {
  it("goes to web map coordinates and back", () => {
    const [x, y] = fromWorld(toWorld([69.7, 23.9]));
    expect(x).toBeCloseTo(69.7, 9); expect(y).toBeCloseTo(23.9, 9);
    expect(toWorld([0, 0])).toEqual([0.5, 0.5]);
  });
  it("fits every point on the screen and does not zoom in on one point without end", () => {
    const points: [number, number][] = [[69.7, 23.9], [69.75, 23.94]];
    const view = fitView(points, [390, 500]);
    for (const [x, y] of points.map(toWorld)) { expect(Math.abs(x - view.x) * 256 * 2 ** view.zoom).toBeLessThan(195); expect(Math.abs(y - view.y) * 256 * 2 ** view.zoom).toBeLessThan(250); }
    expect(fitView([[69.7, 23.9]], [390, 500]).zoom).toBe(18);
  });
});
