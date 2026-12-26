/** Keeps the opened pack and the map overlay in this browser's IndexedDB. Nothing here talks to a server. */
const DATABASE = "bhoomisetu-my-land";
const STORE = "private";

export type StoredOverlay = { name: string; image: Blob; corners: [number, number][]; opacity: number };

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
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
export const clearStored = () => run("readwrite", (store) => store.clear());
