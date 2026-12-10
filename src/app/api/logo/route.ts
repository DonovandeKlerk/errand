import { generateImage, ImageConfigError, ImageLimitError, MODELS, uploadToStorage, neuronsLeftToday } from "@/lib/images";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(req: Request) {
  const { business, industry, style = "modern", color = "" } = (await req.json().catch(() => ({}))) as { business?: string; industry?: string; style?: string; color?: string };
  if (!business) return Response.json({ error: "Business name is missing from your profile." }, { status: 400 });
  const styles = [style, "minimal"]; // 2 generations (was 4) — neuron budget
  try {
    const images = await Promise.all(styles.map((s) => generateImage(
      `flat vector logo for "${business}", a ${industry || "small business"} business, ${s} style, ${color || "strong monochrome brand colour"}, simple icon with clean wordmark, plain white background, no mockup, no watermark`,
      { model: MODELS.logo, width: 1024, height: 1024 })));
    const stored = await Promise.all(images.map((img, i) => uploadToStorage(img, `logos/${Date.now()}-${i}.png`)));
    return Response.json({ images, stored, neuronsLeft: neuronsLeftToday(), provider: process.env.IMAGE_PROVIDER || "cloudflare" });
  } catch (e) {
    if (e instanceof ImageConfigError) return Response.json({ error: e.message, fallback: "svg-templates" }, { status: 503 });
    if (e instanceof ImageLimitError) return Response.json({ error: e.message, fallback: "svg-templates" }, { status: 429 });
    return Response.json({ error: e instanceof Error ? e.message : "Logo generation failed. Retry." }, { status: 502 });
  }
}
