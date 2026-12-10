import { generateImage, compositeAdWithMeta, compositeProductWithBox, ImageConfigError, ImageLimitError, QUOTA_MESSAGE, MODELS, uploadToStorage, neuronsLeftToday, type GenLog, type FooterField } from "@/lib/images";
import sharp from "sharp";
import { formatPrice, headlineAngles } from "@/lib/adDesign";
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
type ProductIn = { name?: string; price?: string; unit?: string; cutout?: string; photo?: string };
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    product?: string; business?: string; headline?: string; goal?: string; format?: string; offer?: string; brandColors?: string[];
    productImage?: string; productImages?: string[]; products?: ProductIn[]; logoImage?: string; contactLine?: string;
    footerFields?: FooterField[]; brandColor?: string; promptOverride?: string; count?: number; variantSeed?: number;
    mode?: string; recompositeOnly?: boolean; baseImage?: string; marketDay?: string; marketTime?: string; marketPlace?: string;
  };
  const { business, headline, goal = "promo", format = "square", offer = "", brandColors = [], logoImage, contactLine = "", promptOverride, count = 4, variantSeed = 0 } = body;
  const mode = body.mode === "restyle" ? "restyle" : "real";
  const size = SIZES[format] || SIZES.square;
  const footerH = Math.round(size.h * 0.12);
  const products: ProductIn[] = (body.products || []).filter((p) => p?.cutout || p?.photo);
  const legacyImg = body.productImage || body.productImages?.[0];
  if (!products.length && legacyImg) products.push({ name: body.product, cutout: legacyImg, photo: legacyImg });
  const firstProd = products[0];
  const angles = headlineAngles(firstProd?.name || body.product, formatPrice(firstProd?.price, firstProd?.unit, firstProd?.name || body.product));
  const heads = headline ? Array.from({ length: count }, () => headline) : Array.from({ length: count }, (_, i) => angles[(i + variantSeed) % 4]);
  const variants = ["bright natural light, market stall setting, wooden table in the foreground, soft morning light", "clean minimal studio background, plain surface, soft shadow", "close-up scene, shallow depth of field, rustic wooden table", "lifestyle scene, hands and market atmosphere, wooden table"];
  const genLog: GenLog[] = [];
  const brandColor = body.brandColor || brandColors[0] || "#171717";
  try {
    // Save-text-only path: re-composite a clean base (no model call, instant).
    if (body.recompositeOnly && body.baseImage) {
      const p0 = products[0];
      const scored = await compositeAdWithMeta(body.baseImage, { headline: heads[0], logoDataUrl: logoImage, businessName: business, width: size.w, height: size.h, footerFields: body.footerFields, footer: contactLine, price: formatPrice(p0?.price, p0?.unit, p0?.name), brandColor });
      const images = [scored.dataUrl];
      return Response.json({ images, cleanImages: [body.baseImage], headlines: heads.slice(0, 1), captions: [CAPTION_TEMPLATES[variantSeed % 4](heads[0], business || "", offer)], prompts: [promptOverride || "recomposite only — no model call"], genLog: [{ model: "none", mode: "recomposite", fields: [], status: 200, ms: 0 }], designScores: [scored.meta.score], productNames: [p0?.name || ""], modes: [mode], neuronsLeft: neuronsLeftToday(), provider: process.env.IMAGE_PROVIDER || "cloudflare" });
    }
    // Neuron budget: ONE scene generation per request (flux-1-schnell, 4 steps,
    // resized to 768px in generateImage); the 4 ads are crop/compose variations of it.
    let scenePromise: Promise<string> | null = null;
    const scenePrompt = promptOverride || `Empty rustic market stall scene for an advertisement background (${size.label}): wooden table in the lower foreground with clear empty space in the centre, empty space in the top third, completely blank unmarked crates and blank hanging signs with no writing on them, no people, market stalls softly blurred behind, ${variants[0]}. Absolutely no product, no food, no printed, stencilled or painted lettering on any surface, and no text, letters, signs with writing, labels or watermark anywhere.`;
    const getScene = () => (scenePromise ??= generateImage(scenePrompt, { model: MODELS.logo, mode: "scene", width: size.w, height: size.h, onLog: (l) => genLog.push(l) }));
    const cropVariant = async (dataUrl: string, i: number): Promise<string> => {
      if (i === 0) return dataUrl;
      try {
        const buf = Buffer.from(dataUrl.split(",")[1] || "", "base64");
        const meta = await sharp(buf).metadata(); const W = meta.width || 768, H = meta.height || 768;
        const cw = Math.round(W * 0.86), ch = Math.round(H * 0.86);
        const left = Math.round(((W - cw) / 2) * ((i % 3) / 2)), top = Math.round(((H - ch) / 2) * (Math.floor(i / 3) % 2));
        const out = await sharp(buf).extract({ left, top, width: cw, height: ch }).resize(size.w, size.h, { fit: "cover" }).png().toBuffer();
        return `data:image/png;base64,${out.toString("base64")}`;
      } catch { return dataUrl; }
    };
    const jobs = heads.map(async (h, i) => {
      const prod = products.length ? products[i % products.length] : undefined;
      const prodImg = prod?.cutout || prod?.photo;
      let clean: string; let prompt: string; let avoidBox: { x: number; y: number; w: number; h: number } | null = null;
      if (mode === "restyle" && prodImg) {
        // Mode B: klein-4b multipart, input_image_0 = this variation's product (resized <512px server-side).
        prompt = promptOverride || `Place the exact product from image 0 — same shape, colour, texture and details — ${variants[i % variants.length]}. Advertising product photo (${size.label}) for a ${goal} campaign. Absolutely no text, letters, signs, labels or watermark anywhere.`;
        const raw = await generateImage(prompt, { model: MODELS.ad, mode: "restyle", width: size.w, height: size.h, refImages: [prodImg], onLog: (l) => genLog.push(l) });
        clean = raw;
      } else if (mode === "real" && prodImg) {
        // Mode A: background scene ONLY (no product, no text), then composite the real cutout on top.
        prompt = scenePrompt;
        const bg = await cropVariant(await getScene(), i);
        const comp = await compositeProductWithBox(bg, prodImg, { width: size.w, height: size.h, footerH });
        clean = comp.dataUrl; avoidBox = comp.bbox;
      } else {
        // No product picked: scene + product via restyle reference if available, else plain scene.
        prompt = promptOverride || `advertising product photo (${size.label}) for a ${goal} campaign featuring ${body.product || "our product"}. Brand colours: ${brandColors.join(", ") || "monochrome"}. ${variants[i % variants.length]}. Absolutely no text, letters, signs, labels, logos or writing anywhere, no watermark.`;
        clean = prodImg
          ? await generateImage(prompt, { model: MODELS.ad, mode: "restyle", width: size.w, height: size.h, refImages: [prodImg], onLog: (l) => genLog.push(l) })
          : await generateImage(prompt, { model: MODELS.logo, mode: "scene", width: size.w, height: size.h, onLog: (l) => genLog.push(l) });
      }
      const priceBadge = formatPrice(prod?.price, prod?.unit, prod?.name);
      let scored = await compositeAdWithMeta(clean, { headline: h, logoDataUrl: logoImage, businessName: business, width: size.w, height: size.h, footerFields: body.footerFields, footer: contactLine, price: priceBadge, brandColor, avoidBox });
      if (scored.meta.score < 80) {
        const retry = await compositeAdWithMeta(clean, { headline: h, logoDataUrl: logoImage, businessName: business, width: size.w, height: size.h, footerFields: body.footerFields, footer: contactLine, price: priceBadge, brandColor, avoidBox, forcePanel: true });
        if (retry.meta.score > scored.meta.score) scored = retry;
      }
      const done = scored.dataUrl; const design = scored.meta;
      await uploadToStorage(done, `ads/${Date.now()}-${i}.png`);
      return { done, clean, prompt, productName: prod?.name || "", design, priceBadge };
    });
    const results = await Promise.all(jobs);
    const images = results.map((r) => r.done);
    const cleanImages = results.map((r) => r.clean);
    const prompts = results.map((r) => r.prompt);
    const ctaLine = [body.marketDay, body.marketTime, body.marketPlace].filter(Boolean).join(" ");
    let captions = heads.map((h, i) => { const base = CAPTION_TEMPLATES[(i + variantSeed) % 4](h, business || "", offer); return ctaLine ? base.replace(`\n\n${business || ""}`, `\n\nSee you ${ctaLine}.\n\n${business || ""}`) : base; });
    captions = captions.map((c, i) => captions.indexOf(c) === i ? c : CAPTION_TEMPLATES[(i + 1) % 4](heads[i], business || "", offer + "(weekend special)"));
    return Response.json({ images, cleanImages, headlines: heads, captions, prompts, genLog, productNames: results.map((r) => r.productName), priceBadges: results.map((r) => r.priceBadge), designScores: results.map((r) => r.design.score), designMeta: results.map((r) => r.design), modes: heads.map(() => mode), neuronsLeft: neuronsLeftToday(), provider: process.env.IMAGE_PROVIDER || "cloudflare" });
  } catch (e) {
    if (e instanceof ImageConfigError) return Response.json({ error: e.message, fallback: "svg-ads", genLog }, { status: 503 });
    if (e instanceof ImageLimitError) return Response.json({ error: QUOTA_MESSAGE, code: "QUOTA_EXCEEDED", fallback: "saved-designs", genLog, neuronsLeft: 0 }, { status: 429 });
    return Response.json({ error: e instanceof Error ? e.message : "Ad generation failed. Retry.", genLog }, { status: 502 });
  }
}
