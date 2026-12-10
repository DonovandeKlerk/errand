import { neuronsUsedToday, neuronsLeftToday } from "@/lib/images";
import { getDiag } from "@/lib/diag";
export const runtime = "nodejs";
const KEYS = ["THESYS_API_KEY","CF_ACCOUNT_ID","CF_API_TOKEN","SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY","NEXTAUTH_SECRET"] as const;
// Core keys the app cannot run without. Supabase is optional (localStorage cache +
// best-effort mirrors work without it), so its absence is reported separately, not as failure.
const REQUIRED = ["THESYS_API_KEY","CF_ACCOUNT_ID","CF_API_TOKEN"] as const;
export async function GET() {
  const present: Record<string, boolean> = {};
  for (const k of KEYS) present[k] = !!process.env[k];
  const missing = REQUIRED.filter((k) => !present[k]);
  const optionalMissing = KEYS.filter((k) => !REQUIRED.includes(k as never) && !present[k]);
  const used = neuronsUsedToday();
  const diag = getDiag();
  return Response.json({
    ok: missing.length === 0,
    model: process.env.THESYS_MODEL || "google/gemini-4-hydrogen-free",
    cloudflareNeuronsToday: used,
    neuronsLeftToday: neuronsLeftToday(),
    supabase: !!(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY),
    supabaseConfigured: !!(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY),
    present, missing, optionalMissing,
    googleConfigured: false, googleRemovedByChoice: true,
    imageProvider: process.env.IMAGE_PROVIDER || "cloudflare",
    cloudflareConfigured: !!(process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN),
    gatewayConfigured: !!process.env.THESYS_API_KEY,
    lastChat: diag.lastChat, chatRuns: diag.chats, chatFailures: diag.failures,
  });
}
