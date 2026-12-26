import type { LandDocument, NewDocument } from "@/land/documents";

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
export const loadStoredOverlay = () => run<StoredOverlay | undefined>("readonly", (store) => store.get("overlay"));
export const storeOverlay = (overlay: StoredOverlay) => run("readwrite", (store) => store.put(overlay, "overlay"));
export const removeStoredOverlay = () => run("readwrite", (store) => store.delete("overlay"));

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
export const loadDocumentFile = (id: string) => run<Blob | undefined>("readonly", (store) => store.get(id), FILES);
export const storeDocument = ({ entry, file }: NewDocument) => change((documents, files) => { documents.put(entry, entry.id); files.put(file, entry.id); });
export const updateDocument = (entry: LandDocument) => run("readwrite", (store) => store.put(entry, entry.id), DOCUMENTS);
export const removeDocument = (id: string) => change((documents, files) => { documents.delete(id); files.delete(id); });
export const clearStored = async () => {
  await run("readwrite", (store) => store.clear());
  await change((documents, files) => { documents.clear(); files.clear(); });
};
