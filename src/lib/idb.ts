/* IndexedDB product library storage. Photos (original + background-removed cutout)
   are far too large for localStorage; IDB persists them across reloads reliably.
   When Supabase Storage is configured, uploads are mirrored there as well (see page). */
export type StoredProduct = { id: string; name: string; price: string; photo: string; cutout: string; createdAt: number };

const DB = "errand-db";
const STORE = "products";
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: "id" }); };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((res, rej) => {
    const t = db.transaction(STORE, mode);
    const r = run(t.objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    t.oncomplete = () => db.close();
  }));
}
export const idbPutProduct = (p: StoredProduct) => tx("readwrite", (s) => s.put(p));
export const idbDeleteProduct = (id: string) => tx("readwrite", (s) => s.delete(id));
export async function idbGetProducts(): Promise<StoredProduct[]> {
  try {
    const all = await tx<StoredProduct[]>("readonly", (s) => s.getAll() as IDBRequest<StoredProduct[]>);
    return all.sort((a, b) => a.createdAt - b.createdAt);
  } catch { return []; }
}
