import type { LandDocument, NewDocument } from "@/land/documents";
import type { Shelf, SyncMark } from "@/land/sync";

/** Keeps each land database in this browser's IndexedDB. Nothing here talks to a server. */
const DATABASE = "bhoomisetu-my-land";
const STORE = "private";
const DOCUMENTS = "documents";
const FILES = "files";
/** The first database. Land files without a name of their own belong here, as they did before there could be several. */
export const MAIN = "main";
/** Every other database is stored apart, so opening or removing one cannot touch another. */
const nameOf = (base: string) => (base === MAIN ? DATABASE : `${DATABASE}:${base}`);

export type StoredOverlay = { name: string; image: Blob; corners: [number, number][]; opacity: number };

const open = (base: string) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(nameOf(base), 2);
    request.onupgradeneeded = () => { for (const name of [STORE, DOCUMENTS, FILES]) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** One transaction. `action` gives back a function that reads the outcome once everything is saved. */
async function change<T>(base: string, names: string[], mode: IDBTransactionMode, action: (stores: IDBObjectStore[]) => () => T): Promise<T> {
  const database = await open(base);
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(names, mode);
      const outcome = action(names.map((name) => transaction.objectStore(name)));
      transaction.oncomplete = () => resolve(outcome());
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
const run = <T,>(base: string, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>, name = STORE): Promise<T> => change(base, [name], mode, ([store]) => { const request = action(store); return () => request.result; });
/** Reads one value and writes the next in a single step, so that two tabs cannot undo each other. */
const alter = <T,>(base: string, key: string, next: (value: T | undefined) => T | undefined): Promise<boolean> => change(base, [STORE], "readwrite", ([store]) => {
  const request = store.get(key);
  let done = false;
  request.onsuccess = () => { const value = next(request.result as T | undefined); if (value !== undefined) { store.put(value, key); done = true; } };
  return () => done;
});

/**
 * Private windows in Safari refuse to store a file as a file, so its bytes are stored instead. Older entries are plain files.
 */
type Bytes = { bytes: ArrayBuffer; type: string };
const pack = async (file: Blob): Promise<Bytes> => ({ bytes: await file.arrayBuffer(), type: file.type });
const unpack = (value: Blob | Bytes | undefined) => (!value || value instanceof Blob ? value : new Blob([value.bytes], { type: value.type }));

const noMark: SyncMark = { deleted: [] };

function makeStore(base: string) {
  const both = (action: (documents: IDBObjectStore, files: IDBObjectStore) => void) => change(base, [DOCUMENTS, FILES], "readwrite", ([documents, files]) => { action(documents, files); return () => undefined; });
  const loadPack = () => run<string | undefined>(base, "readonly", (store) => store.get("pack"));
  const loadDocuments = () => run<LandDocument[]>(base, "readonly", (store) => store.getAll(), DOCUMENTS);
  const loadDocumentFile = async (id: string) => unpack(await run<Blob | Bytes | undefined>(base, "readonly", (store) => store.get(id), FILES));
  /** The list entry and the file are saved together, so neither is left without the other. */
  const storeDocument = async ({ entry, file }: NewDocument) => { const bytes = await pack(file); await both((documents, files) => { documents.put(entry, entry.id); files.put(bytes, entry.id); }); };
  const updateDocument = (entry: LandDocument) => run(base, "readwrite", (store) => store.put(entry, entry.id), DOCUMENTS);
  const dropDocument = (id: string) => both((documents, files) => { documents.delete(id); files.delete(id); });
  const changeMark = async (next: (mark: SyncMark) => SyncMark) => { await alter<SyncMark>(base, "sync", (mark) => next(mark ?? noMark)); };
  /** This device's side of a sync with the person's Drive. */
  const shelf: Shelf = {
    pack: loadPack,
    swapPack: (before, next) => alter<string>(base, "pack", (now) => (now === before ? next : undefined)),
    documents: loadDocuments,
    file: loadDocumentFile,
    put: storeDocument,
    putEntry: async (entry) => { await updateDocument(entry); },
    drop: dropDocument,
    mark: async () => (await run<SyncMark | undefined>(base, "readonly", (store) => store.get("sync"))) ?? noMark,
    setMark: changeMark,
  };
  return {
    base, shelf, loadPack, loadDocuments, loadDocumentFile, storeDocument, updateDocument,
    storePack: (contents: string) => run(base, "readwrite", (store) => store.put(contents, "pack")),
    loadOverlay: async (): Promise<StoredOverlay | undefined> => {
      const overlay = await run<(Omit<StoredOverlay, "image"> & { image: Blob | Bytes }) | undefined>(base, "readonly", (store) => store.get("overlay"));
      return overlay && { ...overlay, image: unpack(overlay.image)! };
    },
    storeOverlay: async (overlay: StoredOverlay) => { const image = await pack(overlay.image); return run(base, "readwrite", (store) => store.put({ ...overlay, image }, "overlay")); },
    removeOverlay: () => run(base, "readwrite", (store) => store.delete("overlay")),
    /** Also notes the deletion, so that the paper is deleted on the person's other devices and not brought back from them. */
    removeDocument: async (id: string) => { await dropDocument(id); await changeMark((mark) => ({ ...mark, deleted: [...mark.deleted, id] })); },
    /** A new Google account starts with nothing matched. Deletions made here still count. */
    forgetMatch: () => changeMark((mark) => ({ deleted: mark.deleted })),
    clear: () => change(base, [STORE, DOCUMENTS, FILES], "readwrite", ([store, documents, files]) => {
      for (const key of ["pack", "overlay", "sync", ...(base === MAIN ? ["gemini"] : [])]) store.delete(key);
      documents.clear();
      files.clear();
      return () => undefined;
    }),
  };
}
export type LandStore = ReturnType<typeof makeStore>;
const stores = new Map<string, LandStore>();
export const landStore = (base: string): LandStore => { const known = stores.get(base) ?? makeStore(base); stores.set(base, known); return known; };

/** hidden: removed from this device on purpose, so a sync does not bring it back. Its file can be opened again. */
export type Base = { id: string; title: string; hidden?: boolean };
/** The databases on this device. A land file saved before there could be several is listed as the first one. */
export async function loadBases(): Promise<Base[]> {
  const bases = (await run<Base[] | undefined>(MAIN, "readonly", (store) => store.get("bases"))) ?? [];
  if (bases.some((item) => item.id === MAIN)) return bases;
  const contents = await landStore(MAIN).loadPack();
  if (!contents) return bases;
  const main: Base = { id: MAIN, title: (JSON.parse(contents) as { title?: string }).title ?? "" };
  await noteBase(main);
  return [main, ...bases];
}
export const noteBase = (base: Base) => alter<Base[]>(MAIN, "bases", (old = []) => (old.some((item) => item.id === base.id) ? old.map((item) => (item.id === base.id ? base : item)) : base.id === MAIN ? [base, ...old] : [...old, base]));
export const forgetBase = (id: string) => alter<Base[]>(MAIN, "bases", (old = []) => old.filter((item) => item.id !== id));
export const loadCurrentBase = () => run<string | undefined>(MAIN, "readonly", (store) => store.get("current"));
export const storeCurrentBase = (id: string) => run(MAIN, "readwrite", (store) => store.put(id, "current"));

/** The person's own Gemini key, used for every database. It is cleared with the first one. */
export const loadKey = () => run<{ key: string; model: string } | undefined>(MAIN, "readonly", (store) => store.get("gemini"));
export const storeKey = (value: { key: string; model: string }) => run(MAIN, "readwrite", (store) => store.put(value, "gemini"));
export const forgetKey = () => run(MAIN, "readwrite", (store) => store.delete("gemini"));
