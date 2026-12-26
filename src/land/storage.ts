import type { LandDocument, NewDocument } from "@/land/documents";
import type { Shelf, SyncMark } from "@/land/sync";

/** Keeps the opened pack, the map overlay and the papers in this browser's IndexedDB. Nothing here talks to a server. */
const DATABASE = "bhoomisetu-my-land";
const STORE = "private";
const DOCUMENTS = "documents";
const FILES = "files";

export type StoredOverlay = { name: string; image: Blob; corners: [number, number][]; opacity: number };

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 2);
    request.onupgradeneeded = () => { for (const name of [STORE, DOCUMENTS, FILES]) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>, name = STORE): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(name, mode);
      const request = action(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const loadStoredPack = () => run<string | undefined>("readonly", (store) => store.get("pack"));
export const storePack = (contents: string) => run("readwrite", (store) => store.put(contents, "pack"));
export const loadStoredOverlay = async (): Promise<StoredOverlay | undefined> => {
  const overlay = await run<(Omit<StoredOverlay, "image"> & { image: Blob | Bytes }) | undefined>("readonly", (store) => store.get("overlay"));
  return overlay && { ...overlay, image: unpack(overlay.image)! };
};
export const storeOverlay = async (overlay: StoredOverlay) => { const image = await pack(overlay.image); return run("readwrite", (store) => store.put({ ...overlay, image }, "overlay")); };
export const removeStoredOverlay = () => run("readwrite", (store) => store.delete("overlay"));

/**
 * Private windows in Safari refuse to store a file as a file, so its bytes are stored instead. Older entries are plain files.
 */
type Bytes = { bytes: ArrayBuffer; type: string };
const pack = async (file: Blob): Promise<Bytes> => ({ bytes: await file.arrayBuffer(), type: file.type });
const unpack = (value: Blob | Bytes | undefined) => (!value || value instanceof Blob ? value : new Blob([value.bytes], { type: value.type }));

/** The person's own Gemini key. It is cleared with everything else. */
export const loadKey = () => run<{ key: string; model: string } | undefined>("readonly", (store) => store.get("gemini"));
export const storeKey = (value: { key: string; model: string }) => run("readwrite", (store) => store.put(value, "gemini"));
export const forgetKey = () => run("readwrite", (store) => store.delete("gemini"));

/** Changes the list of papers and the files together, so neither is left without the other. */
async function change(action: (documents: IDBObjectStore, files: IDBObjectStore) => void) {
  const database = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction([DOCUMENTS, FILES], "readwrite");
      action(transaction.objectStore(DOCUMENTS), transaction.objectStore(FILES));
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const loadDocuments = () => run<LandDocument[]>("readonly", (store) => store.getAll(), DOCUMENTS);
export const loadDocumentFile = async (id: string) => unpack(await run<Blob | Bytes | undefined>("readonly", (store) => store.get(id), FILES));
export const storeDocument = async ({ entry, file }: NewDocument) => { const bytes = await pack(file); await change((documents, files) => { documents.put(entry, entry.id); files.put(bytes, entry.id); }); };
export const updateDocument = (entry: LandDocument) => run("readwrite", (store) => store.put(entry, entry.id), DOCUMENTS);
const dropDocument = (id: string) => change((documents, files) => { documents.delete(id); files.delete(id); });
/** Also notes the deletion, so that the paper is deleted on the person's other devices and not brought back from them. */
export const removeDocument = async (id: string) => { await dropDocument(id); await changeMark((mark) => ({ ...mark, deleted: [...mark.deleted, id] })); };
export const clearStored = async () => {
  await run("readwrite", (store) => store.clear());
  await change((documents, files) => { documents.clear(); files.clear(); });
};

/** Reads one value and writes the next in a single step, so that two tabs cannot undo each other. */
async function alter<T>(key: string, next: (value: T | undefined) => T | undefined): Promise<boolean> {
  const database = await open();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const transaction = database.transaction(STORE, "readwrite");
      const store = transaction.objectStore(STORE);
      const request = store.get(key);
      let done = false;
      request.onsuccess = () => { const value = next(request.result as T | undefined); if (value !== undefined) { store.put(value, key); done = true; } };
      transaction.oncomplete = () => resolve(done);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
const noMark: SyncMark = { deleted: [] };
const changeMark = async (next: (mark: SyncMark) => SyncMark) => { await alter<SyncMark>("sync", (mark) => next(mark ?? noMark)); };

/** This device's side of a sync with the person's Drive. */
export const deviceShelf: Shelf = {
  pack: loadStoredPack,
  swapPack: (before, next) => alter<string>("pack", (now) => (now === before ? next : undefined)),
  documents: loadDocuments,
  file: loadDocumentFile,
  put: storeDocument,
  putEntry: async (entry) => { await updateDocument(entry); },
  drop: dropDocument,
  mark: async () => (await run<SyncMark | undefined>("readonly", (store) => store.get("sync"))) ?? noMark,
  setMark: changeMark,
};
/** A new Google account starts with nothing matched. Deletions made here still count. */
export const forgetMatch = () => changeMark((mark) => ({ deleted: mark.deleted }));
