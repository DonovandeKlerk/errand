/* Local persistence layer (refresh-safe). When Supabase is configured this is the
   offline cache; state is keyed so tab switches / refreshes never reset work. */
function load<T>(key: string, fallback: T): T { try { const r = localStorage.getItem(key); return r ? (JSON.parse(r) as T) : fallback; } catch { return fallback; } }
function save(key: string, value: unknown): boolean { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
export const store = {
  get: load,
  set: save,
  keys: { ledgerExtra: "errand-ledger-extra", imported: "errand-imported", done: "errand-done", reviews: "errand-reviews", permits: "errand-permits", productPhoto: "errand-product-photo", ads: "errand-ads", uploads: "errand-uploads", regSteps: "errand-reg-steps" },
};
