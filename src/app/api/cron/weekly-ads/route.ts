import { generateImage, compositeAd, MODELS } from "@/lib/images";
export const runtime = "nodejs";
export const maxDuration = 120;
/* Vercel Cron (daily 06:00 UTC in vercel.json). Generates fresh ads only when
   WEEKLY_ADS=1 and CRON_SECRET matches. Without a database the inbox lives in
   this process memory — with Supabase configured it persists to Storage/DB.
   Nothing is ever posted anywhere: ads wait in the Ads Inbox for approval. */
let inbox: { img: string; headline: string; createdAt: string }[] = [];
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") || "";
  if (secret && auth !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (process.env.WEEKLY_ADS !== "1") return Response.json({ ok: true, skipped: "WEEKLY_ADS is not enabled on the server" });
  const business = process.env.ADS_BUSINESS_NAME || "Golden Crust Bakes";
  const heads = ["Fresh this week", "Market day favourite", "Baked Friday — gone Saturday", "Weekend pre-orders open"];
  const made = [];
  for (const h of heads) {
    const raw = await generateImage(`advertising photo for a home bakery market stall: "${h}", fresh baked goods on a stall counter, no text, no watermark`, { model: MODELS.logo, width: 1024, height: 1024 });
    const done = await compositeAd(raw, { headline: h, width: 1080, height: 1080, footer: process.env.ADS_CONTACT_LINE || "" });
    made.push({ img: done, headline: h, createdAt: new Date().toISOString() });
  }
  inbox = [...made, ...inbox].slice(0, 20);
  return Response.json({ ok: true, generated: made.length, inboxCount: inbox.length });
}
export { inbox };
