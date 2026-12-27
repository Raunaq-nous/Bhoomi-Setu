import { z } from "zod";
import type { LandPack, LandParcel, LandSource } from "@/land/pack";
import { readZip, writeZip } from "@/land/zip";

/** A paper kept on this device. The file itself is stored next to this entry, under the same id. */
export const documentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.string(),
  size: z.number().nonnegative(),
  addedOn: z.string(),
  /** Papers in the land file that this document is. */
  sourceIds: z.array(z.string()),
  /** Plots the person attached it to by hand. */
  parcelIds: z.array(z.string()),
  /** Words found in a PDF the person added, so that Ask can search them. */
  text: z.string().optional(),
  /** When the plot, place or note was last changed, so that devices agree on the newest. */
  changedAt: z.number().optional(),
  /** Set for a picture taken on the land, as against a picture of a paper. */
  photo: z.object({
    position: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).optional(),
    /** Whether the place came from the photo itself, from the phone when it was taken, or by tapping the map. */
    placedBy: z.enum(["photo", "phone", "hand"]).optional(),
    accuracy: z.number().nonnegative().optional(),
    takenOn: z.string().optional(),
    note: z.string().optional(),
    /** A small copy for the map and the list. */
    thumb: z.string().startsWith("data:image/").optional(),
  }).optional(),
});
export type LandDocument = z.infer<typeof documentSchema>;
export type NewDocument = { entry: LandDocument; file: Blob };
export type AddResult = { added: number; already: number; copies: number; unlisted: string[]; failed: string[] };

const types: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", json: "application/json", txt: "text/plain", csv: "text/csv" };
export const typeOf = (name: string, given = "") => given || types[name.split(".").at(-1)!.toLowerCase()] || "application/octet-stream";

/** Drive swaps some characters in names, and browsers add "(1)" to repeated downloads. */
const plainName = (name: string) => name.normalize("NFC").toLowerCase().replace(/\s*\(\d+\)(?=\.[^.]+$)/, "").replace(/[^\p{L}\p{N}\p{M}.]+/gu, " ").trim();

/** Same name and same size. Without a size in the land file the name has to be enough. */
export function matchSources(sources: LandSource[], name: string, size: number) {
  const plain = plainName(name);
  const same = sources.filter((source) => source.files.some((file) => plainName(file.name) === plain && (file.size === undefined || file.size === size)));
  const listed = same.filter((source) => source.reading !== "duplicate");
  return { listed: listed.map((source) => source.id), copy: same.length > 0 && listed.length === 0 };
}

const LIST = "bhoomi-setu-papers.json";
const listSchema = z.object({ format: z.literal("bhoomisetu-papers"), documents: z.array(documentSchema.extend({ path: z.string() })) });

const isPackName = (name: string) => /\.landpack\.json$/i.test(name);
export const isZip = (file: File) => /\.zip$/i.test(file.name) || file.type === "application/zip" || file.type === "application/x-zip-compressed";

/**
 * Sorts chosen files. A file picked by hand is always kept. From a ZIP, only papers named in the land file are kept,
 * because a Drive folder can also hold identity cards and private letters. Each paper is saved before the next one is
 * read, so a large ZIP never sits in memory. An error from `save` stops the work, because it means the device is full.
 */
export async function sortFiles(files: File[], pack: LandPack, existing: LandDocument[], today: string, parcelId: string | undefined, save: (item: NewDocument) => Promise<void>, onProgress?: (done: number, total: number) => void): Promise<AddResult> {
  const result: AddResult = { added: 0, already: 0, copies: 0, unlisted: [], failed: [] };
  const held = [...existing];
  const known = () => held;
  const parcels = new Set(pack.parcels.map((parcel) => parcel.id));
  const sources = new Set(pack.sources.map((source) => source.id));
  const holds = (name: string, size: number, ids: string[]) => known().some((item) => item.size === size && plainName(item.name) === plainName(name) && ids.every((id) => item.sourceIds.includes(id)));
  const add = async (entry: Omit<LandDocument, "type" | "addedOn"> & { type?: string; addedOn?: string }, file: Blob) => {
    const type = typeOf(entry.name, entry.type || file.type);
    const kept = { ...entry, type, addedOn: entry.addedOn ?? today };
    await save({ entry: kept, file: file.type === type ? file : new Blob([file], { type }) });
    held.push(kept);
    result.added += 1;
  };

  for (const file of files) {
    if (!isZip(file)) {
      const { listed } = matchSources(pack.sources, file.name, file.size);
      if (!parcelId && listed.length && holds(file.name, file.size, listed)) { result.already += 1; continue; }
      await add({ id: crypto.randomUUID(), name: file.name, type: file.type, size: file.size, sourceIds: listed, parcelIds: parcelId ? [parcelId] : [] }, file);
      continue;
    }
    let entries;
    try { entries = await readZip(file); } catch { result.failed.push(file.name); continue; }
    const carried = new Map<string, LandDocument>();
    const list = entries.find((entry) => entry.path === LIST);
    if (list) {
      const parsed = listSchema.safeParse(await list.read().then((blob) => blob.text()).then(JSON.parse).catch(() => null));
      if (parsed.success) for (const { path, ...entry } of parsed.data.documents) carried.set(path, entry);
    }
    let done = 0;
    for (const entry of entries) {
      onProgress?.(++done, entries.length);
      if (entry === list || entry.name.startsWith(".") || entry.path.startsWith("__MACOSX/") || isPackName(entry.name)) continue;
      const before = carried.get(entry.path);
      const { listed, copy } = matchSources(pack.sources, entry.name, entry.size);
      if (before ? known().some((item) => item.id === before.id) || (before.sourceIds.length > 0 && !before.parcelIds.length && holds(before.name, before.size, before.sourceIds)) : listed.length > 0 && holds(entry.name, entry.size, listed)) { result.already += 1; continue; }
      if (!before && !listed.length) { if (copy) result.copies += 1; else result.unlisted.push(entry.name); continue; }
      const blob = await entry.read().catch(() => null);
      if (!blob) { result.failed.push(entry.name); continue; }
      if (before) await add({ ...before, size: blob.size, sourceIds: before.sourceIds.filter((id) => sources.has(id)), parcelIds: before.parcelIds.filter((id) => parcels.has(id)) }, blob);
      else await add({ id: crypto.randomUUID(), name: entry.name, size: entry.size, sourceIds: listed, parcelIds: [] }, blob);
    }
  }
  return result;
}

/** The land file inside a ZIP, if it has one. */
export async function packInZip(file: File): Promise<string | undefined> {
  const entry = (await readZip(file)).find((item) => isPackName(item.name));
  return entry && (await entry.read()).text();
}

/** One ZIP with the land file and every paper kept here, plus a list that lets the page put each one back where it was. */
export async function bundleDocuments(documents: LandDocument[], load: (id: string) => Promise<Blob | undefined>, pack?: LandPack): Promise<Blob> {
  const files: { path: string; blob: Blob }[] = [];
  const listed: (LandDocument & { path: string })[] = [];
  for (const [index, item] of documents.entries()) {
    const blob = await load(item.id);
    if (!blob) continue;
    const path = `papers/${String(index + 1).padStart(3, "0")}/${item.name.replace(/[\\/]/g, "_")}`;
    files.push({ path, blob });
    listed.push({ ...item, path });
  }
  return writeZip([...(pack ? [{ path: "my-land.landpack.json", blob: new Blob([JSON.stringify(pack)]) }] : []), { path: LIST, blob: new Blob([JSON.stringify({ format: "bhoomisetu-papers", documents: listed })]) }, ...files]);
}

/** Every paper that says something about this plot, without repeats. */
export const sourcesForParcel = (pack: LandPack, parcel: LandParcel) => [...new Set([
  ...(parcel.recordedHolder?.sourceIds ?? []), ...parcel.areas.flatMap((item) => item.sourceIds), ...parcel.boundaries.flatMap((item) => item.sourceIds),
  ...(parcel.pin?.sourceIds ?? []), ...parcel.notes.flatMap((item) => item.sourceIds),
  ...pack.events.filter((item) => item.parcelIds.includes(parcel.id)).flatMap((item) => item.sourceIds),
  ...pack.cases.filter((item) => item.parcelIds.includes(parcel.id)).flatMap((item) => item.lastKnown.sourceIds),
  ...pack.findings.filter((item) => item.parcelIds.includes(parcel.id)).flatMap((item) => item.sourceIds),
  ...pack.shapes.filter((item) => item.parcelId === parcel.id).flatMap((item) => item.survey?.sourceIds ?? []),
])];

export const formatSize = (bytes: number) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);
