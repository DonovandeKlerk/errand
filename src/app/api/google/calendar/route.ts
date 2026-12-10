import { accessToken } from "../callback/route";
export const runtime = "nodejs";
export async function GET(req: Request) {
  const tok = await accessToken(req);
  if (!tok) return Response.json({ error: "Google not connected. Use Connect Google first." }, { status: 401 });
  const now = new Date(); const in30 = new Date(Date.now() + 30 * 864e5);
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${now.toISOString()}&timeMax=${in30.toISOString()}&singleEvents=true&orderBy=startTime&maxResults=30`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } });
  if (!r.ok) return Response.json({ error: `Google Calendar returned ${r.status}. Disconnect and reconnect.` }, { status: 502 });
  const j = await r.json();
  const events = (j.items || []).map((e: { summary?: string; start?: { dateTime?: string; date?: string } }) => ({ title: e.summary || "(no title)", when: (e.start?.dateTime || e.start?.date || "").slice(0, 16).replace("T", " ") }));
  return Response.json({ events });
}
