/* Slip/statement reading on Cloudflare Workers AI vision (free tier) — no Gemini needed.
   Model: @cf/meta/llama-3.2-11b-vision-instruct (agreement accepted via API on this account). */
export const runtime = "nodejs";
const MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

function extractLines(text: string): unknown[] | null {
  try { const v = JSON.parse(text); if (Array.isArray(v)) return v; } catch {}
  const start = text.indexOf("[");
  const end = text.indexOf("}]", start);
  if (start >= 0 && end > start) { try { return JSON.parse(text.slice(start, end + 2)); } catch {} }
  const m = text.match(/\{[\s\S]*?\}/);
  if (m) { try { return [JSON.parse(m[0])]; } catch {} }
  return null;
}

export async function POST(req: Request) {
  const { dataUrl } = (await req.json().catch(() => ({}))) as { dataUrl?: string };
  const account = process.env.CF_ACCOUNT_ID, token = process.env.CF_API_TOKEN;
  if (!account || !token) return Response.json({ error: "Cloudflare Workers AI is not configured (CF_ACCOUNT_ID / CF_API_TOKEN missing). Add them in Vercel env vars, then retry. CSV import works without it." }, { status: 503 });
  if (!dataUrl || !dataUrl.startsWith("data:")) return Response.json({ error: "No image data received. Upload again." }, { status: 400 });
  const m = dataUrl.match(/^data:([^;,]+);base64,([\s\S]*)$/);
  if (!m) return Response.json({ error: "Image data was malformed." }, { status: 400 });
  const prompt = `Read this bank statement page or cash slip photo. Output ONLY one JSON array and stop immediately after the closing bracket. Each item: {"date":"4 Nov","desc":"Eggs","amount":86,"dir":"out","category":"Stock","conf":90}. Costs are dir "out" with positive amount, income is dir "in". Categories: Sales, Stock, Rent, Transport, Wages, Utilities, Bank fees, Other. conf is your confidence 0-100. Only lines actually visible in the image. No prose, no second array.`;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ prompt, image: [m[2]], max_tokens: 700 }) });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    if (/neuron|limit|quota|exceeded/i.test(txt) || r.status === 429) return Response.json({ error: "Cloudflare daily free-tier limit reached (resets 00:00 UTC). Try again tomorrow, or import a CSV meanwhile." }, { status: 429 });
    return Response.json({ error: `Vision model returned ${r.status}: ${txt.slice(0, 160)}` }, { status: 502 });
  }
  const j = await r.json().catch(() => ({}));
  const text: string = j?.result?.response || "";
  const raw = extractLines(text);
  if (!raw) return Response.json({ error: "Vision model returned unreadable lines. Try a clearer, straight-on photo." }, { status: 502 });
  const lines = raw.filter((l): l is Record<string, unknown> => !!l && typeof l === "object" && typeof (l as { amount?: unknown }).amount === "number")
    .map((l) => ({ date: String(l.date || "Today"), desc: String(l.desc || "Line"), amount: Math.abs(Number(l.amount)), dir: l.dir === "in" ? "in" : "out", category: String(l.category || "Other"), conf: Math.min(100, Math.max(0, Number(l.conf ?? 70))) }));
  if (!lines.length) return Response.json({ error: "No lines could be read from that image. Try a clearer photo." }, { status: 502 });
  return Response.json({ lines, neuronsUsed: j?.result?.usage?.neurons ?? null, provider: "cloudflare-vision" });
}
