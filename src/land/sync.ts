import { z } from "zod";
import { carryOver } from "@/land/ask";
import { documentSchema, type LandDocument, type NewDocument } from "@/land/documents";
import type { Drive, DriveFile } from "@/land/drive";
import { readLandPack } from "@/land/pack";

/** What this device remembers about the last time it matched Drive. */
export type SyncMark = { packMd5?: string; packPrint?: string; deleted: string[] };
export type Shelf = {
  pack: () => Promise<string | undefined>;
  /** Saves the pack only if it is still what `pack()` gave before. */
  swapPack: (before: string | undefined, next: string) => Promise<boolean>;
  documents: () => Promise<LandDocument[]>;
  file: (id: string) => Promise<Blob | undefined>;
  put: (item: NewDocument) => Promise<void>;
  putEntry: (entry: LandDocument) => Promise<void>;
  drop: (id: string) => Promise<void>;
  mark: () => Promise<SyncMark>;
  setMark: (change: (mark: SyncMark) => SyncMark) => Promise<void>;
};
export type SyncResult = { pack: boolean; papers: boolean; again: boolean; sent: number };

const listSchema = z.object({ format: z.literal("bhoomisetu-list"), documents: z.array(documentSchema), deleted: z.array(z.string()) });
type PaperList = Omit<z.infer<typeof listSchema>, "format">;

export async function printOf(contents: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(contents));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export class UnreadableDrive extends Error {}

/** Two copies of the land file, each changed on its own device. The later-prepared file leads, and additions to either are kept. */
export function joinPacks(mine: string, theirs: string): string {
  const here = readLandPack(mine);
  const there = readLandPack(theirs);
  if (!there.ok) throw new UnreadableDrive();
  if (!here.ok) return theirs;
  return JSON.stringify(here.pack.preparedOn > there.pack.preparedOn ? carryOver(there.pack, here.pack) : carryOver(here.pack, there.pack));
}

/** Newest change wins for each paper, and a paper deleted on one device stays deleted. */
export function joinLists(mine: PaperList, theirs: PaperList): PaperList & { renamed: Map<string, string> } {
  const deleted = [...new Set([...theirs.deleted, ...mine.deleted])];
  const joined = new Map(theirs.documents.map((item) => [item.id, item]));
  const renamed = new Map<string, string>();
  for (const item of mine.documents) {
    const other = joined.get(item.id);
    if (other) { if ((item.changedAt ?? 0) > (other.changedAt ?? 0)) joined.set(item.id, item); continue; }
    // The same ZIP opened on two devices gives each paper two ids. Drive's id is kept.
    const twin = theirs.documents.find((known) => known.name === item.name && known.size === item.size && Boolean(known.photo) === Boolean(item.photo) && known.sourceIds.join() === item.sourceIds.join());
    if (twin && !deleted.includes(twin.id)) renamed.set(item.id, twin.id); else joined.set(item.id, item);
  }
  return { documents: [...joined.values()].filter((item) => !deleted.includes(item.id)), deleted, renamed };
}

/** The same content, whatever order the fields were written in. */
const plain = (value: unknown) => JSON.stringify(value, (_key, part: unknown) => (part && typeof part === "object" && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1))) : part));
const same = (a: unknown, b: unknown) => plain(a) === plain(b);

const json = (contents: string) => new Blob([contents], { type: "application/json" });

/** Matches this device with Drive once. Papers are sent before the list that names them, so a broken connection never leaves a name without a file. */
export async function syncOnce(drive: Drive, shelf: Shelf, onProgress?: (done: number, total: number) => void): Promise<SyncResult> {
  const files = await drive.list();
  const result: SyncResult = { pack: false, papers: false, again: false, sent: 0 };

  const land = files.find((file) => file.role === "land");
  const mine = await shelf.pack();
  const mark = await shelf.mark();
  const changedHere = mine !== undefined && (await printOf(mine)) !== mark.packPrint;
  const changedThere = Boolean(land) && land!.md5 !== mark.packMd5;
  const send = async (contents: string) => { const sent = await drive.write({ fileId: land?.id, name: "my-land.landpack.json", role: "land", body: json(contents) }); await shelf.setMark((old) => ({ ...old, packMd5: sent.md5 })); };
  const settle = async (contents: string) => { const packPrint = await printOf(contents); await shelf.setMark((old) => ({ ...old, packPrint })); };
  if (land && changedThere) {
    const theirs = await (await drive.read(land.id)).text();
    if (!readLandPack(theirs).ok) throw new UnreadableDrive();
    const next = mine !== undefined && changedHere ? joinPacks(mine, theirs) : theirs;
    if (next !== mine && !(await shelf.swapPack(mine, next))) result.again = true;
    else {
      result.pack = next !== mine;
      if (next !== theirs) await send(next); else await shelf.setMark((old) => ({ ...old, packMd5: land.md5 }));
      await settle(next);
    }
  } else if (mine !== undefined && (!land || changedHere)) { await send(mine); await settle(mine); }

  const listFile = files.find((file) => file.role === "list");
  let theirs: PaperList = { documents: [], deleted: [] };
  if (listFile) {
    const read = listSchema.safeParse(await drive.read(listFile.id).then((blob) => blob.text()).then(JSON.parse).catch(() => null));
    if (!read.success) throw new UnreadableDrive();
    theirs = { documents: read.data.documents, deleted: read.data.deleted };
  }
  const own = await shelf.documents();
  const joined = joinLists({ documents: own, deleted: mark.deleted }, theirs);
  for (const [from, to] of joined.renamed) {
    const file = await shelf.file(from);
    const entry = joined.documents.find((item) => item.id === to)!;
    if (file && !(await shelf.file(to))) await shelf.put({ entry, file });
    await shelf.drop(from);
    result.papers = true;
  }
  const known = new Map(own.map((item) => [item.id, item]));
  for (const entry of joined.documents) if (!same(known.get(entry.id), entry)) { await shelf.putEntry(entry); result.papers = true; }
  for (const id of joined.deleted) if (known.has(id)) { await shelf.drop(id); result.papers = true; }

  const stored = new Map<string, DriveFile>(files.flatMap((file) => (file.role === "paper" && file.paperId ? [[file.paperId, file] as const] : [])));
  const waiting = joined.documents.filter((item) => !stored.has(item.id));
  const missing = new Set<string>();
  for (const [index, entry] of waiting.entries()) {
    onProgress?.(index + 1, waiting.length);
    const file = await shelf.file(entry.id);
    if (!file) { missing.add(entry.id); continue; }
    await drive.write({ name: entry.name, role: "paper", paperId: entry.id, body: file });
    result.sent += 1;
  }
  for (const id of joined.deleted) { const file = stored.get(id); if (file) await drive.trash(file.id); }
  const list: PaperList = { documents: joined.documents.filter((item) => !missing.has(item.id) || theirs.documents.some((other) => other.id === item.id)), deleted: joined.deleted };
  if (!listFile || !same(list, theirs)) await drive.write({ fileId: listFile?.id, name: "papers.json", role: "list", body: json(JSON.stringify({ format: "bhoomisetu-list", ...list })) });
  return result;
}

export async function fetchPaper(drive: Drive, id: string): Promise<Blob | undefined> {
  const file = (await drive.list()).find((item) => item.paperId === id);
  return file && drive.read(file.id);
}
