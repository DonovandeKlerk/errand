export const runtime = "nodejs";
export async function GET(req: Request) {
  const url = new URL(req.url); const code = url.searchParams.get("code");
  const origin = url.origin;
  if (!code) return Response.redirect(`${origin}/?gcal=error`);
  try {
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID || "", client_secret: process.env.GOOGLE_CLIENT_SECRET || "", redirect_uri: `${origin}/api/google/callback`, grant_type: "authorization_code" }) });
    const tok = await r.json();
    if (!tok.refresh_token && !tok.access_token) return Response.redirect(`${origin}/?gcal=error`);
    const payload = Buffer.from(JSON.stringify({ refresh: tok.refresh_token || "", access: tok.access_token || "" })).toString("base64url");
    const res = Response.redirect(`${origin}/?gcal=connected`);
    res.headers.set("set-cookie", `errand-google=${payload}; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax`);
    return res;
  } catch { return Response.redirect(`${origin}/?gcal=error`); }
}
async function accessToken(req: Request): Promise<string | null> {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(/errand-google=([^;]+)/); if (!m) return null;
  try {
    const stored = JSON.parse(Buffer.from(m[1], "base64url").toString());
    if (!stored.refresh) return stored.access || null;
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ refresh_token: stored.refresh, client_id: process.env.GOOGLE_CLIENT_ID || "", client_secret: process.env.GOOGLE_CLIENT_SECRET || "", grant_type: "refresh_token" }) });
    const j = await r.json(); return j.access_token || null;
  } catch { return null; }
}
export { accessToken };
