import { generateImage, compositeAd, ImageConfigError, ImageLimitError, MODELS, uploadToStorage, neuronsLeftToday } from "@/lib/images";
export const runtime = "nodejs";
export const maxDuration = 120;
const SIZES: Record<string, { w: number; h: number; label: string }> = {
  square: { w: 1080, h: 1080, label: "1:1 post (1080x1080)" },
  story: { w: 1080, h: 1920, label: "9:16 story (1080x1920)" },
  banner: { w: 1200, h: 628, label: "16:9 banner (1200x628)" },
};
const CAPTION_TEMPLATES = [
  (h: string, b: string, o: string) => `${h}\n\n${o ? o + " " : ""}Fresh, small-batch and made to order — find us at the market this weekend.\n\n${b}\n\n#marketday #smallbusiness #fresh #shoplocal`,
  (h: string, b: string, o: string) => `${h} ✨\n\n${o ? o + " " : ""}Baked this week, gone this weekend. Pre-orders close Friday noon.\n\n${b}\n\n#weekendbakes #homebakery #supportlocal`,
  (h: string, b: string, o: string) => `One for the weekend: ${h}\n\n${o ? o + " " : ""}Small batches, real ingredients, no shortcuts.\n\n${b}\n\n#marketstall #freshdaily #buylocal`,
  (h: string, b: string, o: string) => `${h}\n\n${o ? o + " " : ""}This week's favourite is already on the counter. Come say hi at the stall.\n\n${b}\n\n#stall4 #bakedfresh #localbaker`,
];
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { product?: string; business?: string; headline?: string; goal?: string; format?: string; offer?: string; brandColors?: string[]; productImage?: string; productImages?: string[]; logoImage?: string; contactLine?: string; promptOverride?: string; count?: number; variantSeed?: number };
  const { product, business, headline, goal = "promo", format = "square", offer = "", brandColors = [], logoImage, contactLine = "", promptOverride, count = 4, variantSeed = 0 } = body;
  const size = SIZES[format] || SIZES.square;
  const refs = [body.productImage, ...(body.productImages || [])].filter((x): x is string => !!x && x.startsWith("data:"));
  const heads = headline ? Array.from({ length: count }, () => headline) : Array.from({ length: count }, (_, i) => [`Fresh from ${business || "our kitchen"}`, `This weekend only`, `${product || "Our favourite"} — made fresh`, `Market day favourite`][(i + variantSeed) % 4]);
  const variants = ["bright natural light, market stall setting", "clean minimal studio background", "close-up hero shot, shallow depth of field", "lifestyle shot, hands serving"];
  const prompts = heads.map((h, i) => promptOverride || `advertising product photo (${size.label}) for a ${goal} campaign featuring ${product || "our product"}${offer ? `, offer: ${offer}` : ""}. Brand colours: ${brandColors.join(", ") || "monochrome"}. Keep the product exactly as in the reference photo. ${variants[(i + variantSeed) % 4]}. Absolutely no text, letters, words, numbers, signs, labels, logos or writing anywhere in the image, plain unmarked crates and stalls only, no watermark — text and logo are added afterwards.`);
  try {
    // Generate in parallel so a 4-ad batch lands in roughly one image's time, not four.
    const images = await Promise.all(heads.map(async (h, i) => {
      const raw = await generateImage(prompts[i], { model: MODELS.ad, width: size.w, height: size.h, refImages: refs });
      const done = await compositeAd(raw, { headline: h, logoDataUrl: logoImage, width: size.w, height: size.h, footer: contactLine });
      await uploadToStorage(done, `ads/${Date.now()}-${i}.png`);
      return done;
    }));
    // (images array is in headline order because Promise.all preserves order)
    let captions = heads.map((h, i) => CAPTION_TEMPLATES[(i + variantSeed) % 4](h, business || "", offer));
    // duplicate guard: if two captions collide, regenerate the later one with a different template
    captions = captions.map((c, i) => captions.indexOf(c) === i ? c : CAPTION_TEMPLATES[(i + 1) % 4](heads[i], business || "", offer + "(weekend special)"));
    return Response.json({ images, headlines: heads, captions, prompts, neuronsLeft: neuronsLeftToday(), provider: process.env.IMAGE_PROVIDER || "cloudflare" });
  } catch (e) {
    if (e instanceof ImageConfigError) return Response.json({ error: e.message, fallback: "svg-ads" }, { status: 503 });
    if (e instanceof ImageLimitError) return Response.json({ error: e.message, fallback: "svg-ads" }, { status: 429 });
    return Response.json({ error: e instanceof Error ? e.message : "Ad generation failed. Retry." }, { status: 502 });
  }
}
