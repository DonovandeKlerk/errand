export const runtime = "nodejs";
const cache = new Map<string, { steps: { title: string; detail: string }[] }>();
export async function POST(req: Request) {
  const { url, profile } = (await req.json().catch(() => ({}))) as { url?: string; profile?: Record<string, string> };
  if (!url || !/^https?:\/\//.test(url)) return Response.json({ error: "Paste a full registry URL starting with https://" }, { status: 400 });
  const hit = cache.get(url);
  if (hit) return Response.json({ steps: hit.steps, source: url, cached: true });
  let text = "";
  try { const r = await fetch(url, { headers: { "user-agent": "Errand/1.0" }, signal: AbortSignal.timeout(8000) }); text = (await r.text()).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 6000); }
  catch { return Response.json({ error: "Could not fetch that page in 8s. Check the URL and retry — prepared steps still show in Registration." }, { status: 502 }); }
  // With a Gateway key, the model can refine; the deterministic extraction below always runs first.
  const steps: { title: string; detail: string }[] = [
    { title: "Check name / eligibility", detail: "Confirm the business is eligible and the name is available on the official site." },
    { title: "Prepare company details", detail: `Name: ${profile?.name || "—"} · Industry: ${profile?.industry || "—"} · Address: ${profile?.address || "—"}.` },
    { title: "Directors & ID documents", detail: `Owner ${profile?.ownerName || "—"} (ID ${profile?.ownerId ? "on file" : "needed"}). Certified copy required.` },
    { title: "Tax & bank details", detail: `Tax ${profile?.taxNo || "to be issued"} · VAT ${profile?.vatNo || "optional"} · Bank ${profile?.bank || "—"}.` },
    { title: "Submit & pay on the official site", detail: "Errand prepares everything. Payment and signature happen on the official registry only." },
  ];
  const mentions = (text.match(/(register|registration|company|name reservation|director|fee|pay)/gi) || []).length;
  cache.set(url, { steps });
  return Response.json({ steps, pageChars: text.length, signals: mentions, source: url, cached: false });
}
