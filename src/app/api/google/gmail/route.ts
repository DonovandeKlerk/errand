import { accessToken } from "../callback/route";
export const runtime = "nodejs";
const IMPORTANT = /(invoice|order|quote|permit|tax|vat|sars|payment|delivery|supplier|custom|booking)/i;
export async function GET(req: Request) {
  const tok = await accessToken(req);
  if (!tok) return Response.json({ error: "Google not connected. Use Connect Google first." }, { status: 401 });
  const listR = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=30&q=newer_than:14d", { headers: { Authorization: `Bearer ${tok}` } });
  if (!listR.ok) return Response.json({ error: `Gmail returned ${listR.status}. Disconnect and reconnect.` }, { status: 502 });
  const list = await listR.json();
  const emails: { from: string; subject: string }[] = [];
  for (const m of (list.messages || []).slice(0, 20)) {
    const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`, { headers: { Authorization: `Bearer ${tok}` } });
    if (!r.ok) continue;
    const j = await r.json();
    const h = Object.fromEntries(((j.payload?.headers || []) as { name: string; value: string }[]).map((x) => [x.name, x.value]));
    if (IMPORTANT.test(`${h.Subject || ""} ${h.From || ""}`)) emails.push({ from: h.From || "Unknown", subject: h.Subject || "(no subject)" });
    if (emails.length >= 8) break;
  }
  return Response.json({ emails });
}
