export const runtime = "nodejs";
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const settings = { enabled: !!body.enabled, day: String(body.day || "Saturday"), time: String(body.time || "09:00") };
  const res = Response.json({ ok: true, settings });
  res.headers.set("set-cookie", `errand-ad-settings=${Buffer.from(JSON.stringify(settings)).toString("base64url")}; Path=/; Max-Age=${60 * 60 * 24 * 90}; SameSite=Lax`);
  return res;
}
export async function GET(req: Request) {
  const m = (req.headers.get("cookie") || "").match(/errand-ad-settings=([^;]+)/);
  if (!m) return Response.json({ enabled: false, day: "Saturday", time: "09:00" });
  try { return Response.json(JSON.parse(Buffer.from(m[1], "base64url").toString())); } catch { return Response.json({ enabled: false, day: "Saturday", time: "09:00" }); }
}
