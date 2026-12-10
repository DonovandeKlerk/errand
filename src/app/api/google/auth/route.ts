export const runtime = "nodejs";
export async function GET(req: Request) {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id) return Response.json({ error: "GOOGLE_CLIENT_ID is not configured on the server. Add it in Vercel env vars (see README setup), then retry." }, { status: 503 });
  const origin = new URL(req.url).origin;
  const params = new URLSearchParams({ client_id: id, redirect_uri: `${origin}/api/google/callback`, response_type: "code", access_type: "offline", prompt: "consent", scope: "openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/gmail.readonly" });
  return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}
