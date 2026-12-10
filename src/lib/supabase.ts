/* Supabase is used only when SUPABASE_URL + SUPABASE_ANON_KEY are set (see /api/health).
   Until then the app persists locally so nothing resets — the banner tells the user exactly that. */
export function supabaseConfig() {
  return { url: process.env.NEXT_PUBLIC_SUPABASE_URL || "", anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "", configured: false };
}
export async function mirrorProfileToSupabase(profile: unknown): Promise<boolean> {
  const cfg = supabaseConfig();
  if (!cfg.configured) return false;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/profiles`, { method: "POST", headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ data: profile }) });
    return res.ok;
  } catch { return false; }
}
