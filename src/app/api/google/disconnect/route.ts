export const runtime = "nodejs";
export async function POST() {
  const res = Response.json({ ok: true });
  res.headers.set("set-cookie", "errand-google=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
  return res;
}
