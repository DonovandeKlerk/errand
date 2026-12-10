/* IndexedDB storage: product library photos (original + cutout) and cached screen specs.
   Photos are far too large for localStorage; IDB persists them across reloads reliably.
   Screen specs are cached keyed by screen id + a hash of the underlying data. */
export type StoredProduct = { id: string; name: string; price: string; unit?: string; photo: string; cutout: string; createdAt: number };
export type StoredScreen = { id: string; spec: string; hash: string; ts: number };

const DB = "errand-db";
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("products")) db.createObjectStore("products", { keyPath: "id" });
      if (!db.objectStoreNames.contains("screens")) db.createObjectStore("screens", { keyPath: "id" });
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((res, rej) => {
    const t = db.transaction(store, mode);
    const r = run(t.objectStore(store));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    t.oncomplete = () => db.close();
  }));
}
export const idbPutProduct = (p: StoredProduct) => tx("products", "readwrite", (s) => s.put(p));
export const idbDeleteProduct = (id: string) => tx("products", "readwrite", (s) => s.delete(id));
export async function idbGetProducts(): Promise<StoredProduct[]> {
  try {
    const all = await tx<StoredProduct[]>("products", "readonly", (s) => s.getAll() as IDBRequest<StoredProduct[]>);
    return all.sort((a, b) => a.createdAt - b.createdAt);
  } catch { return []; }
}
export const idbPutScreen = (id: string, spec: string, hash: string) => tx("screens", "readwrite", (s) => s.put({ id, spec, hash, ts: Date.now() } as StoredScreen)).catch(() => undefined);
export async function idbGetScreen(id: string): Promise<StoredScreen | null> {
  try { return (await tx<StoredScreen | undefined>("screens", "readonly", (s) => s.get(id) as IDBRequest<StoredScreen | undefined>)) || null; } catch { return null; }
}

export async function idbClearScreens(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((res, rej) => { const t = db.transaction("screens", "readwrite"); t.objectStore("screens").clear(); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
    db.close();
  } catch { /* cache is best-effort */ }
}
