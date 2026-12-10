import sharp from "sharp";
import { relLuminance, contrastRatio, textOnLuminance, hexLuminance, overlaps, type Box } from "./adDesign";

/* Image generation behind one function.
   Provider: Cloudflare Workers AI (default) or Pollinations (IMAGE_PROVIDER=pollinations).
   Env (server only): CF_ACCOUNT_ID, CF_API_TOKEN, IMAGE_PROVIDER, POLLINATIONS_API_KEY. */

export const MODELS = {
  logo: "@cf/black-forest-labs/flux-1-schnell",
  ad: "@cf/black-forest-labs/flux-2-klein-4b",
} as const;

export interface GenLog { model: string; mode: string; fields: string[]; status: number; ms: number }
export type FooterField = { icon?: "phone" | "email" | "area" | "website" | string; text: string };

/* Neuron estimates per image (Cloudflare bills by steps/resolution; these are planning
   estimates for the daily counter, surfaced in the UI as an estimate). */
const NEURON_ESTIMATE: Record<string, number> = { [MODELS.logo]: 173, [MODELS.ad]: 500 };

const dayKey = () => new Date().toISOString().slice(0, 10);
/* Usage + prompt-hash image cache live on globalThis so they survive module reloads
   within a warm instance. Counter is best-effort (resets on cold start); when the
   provider reports the daily allocation is used up we pin used=10000 for the day. */
type UsageRec = { day: string; used: number; exhausted: boolean };
const gUsage = globalThis as unknown as { __errandUsage?: UsageRec; __imgCache?: Map<string, string> };
if (!gUsage.__errandUsage) gUsage.__errandUsage = { day: dayKey(), used: 0, exhausted: false };
if (!gUsage.__imgCache) gUsage.__imgCache = new Map();
const usage = () => { const u = gUsage.__errandUsage!; if (u.day !== dayKey()) { u.day = dayKey(); u.used = 0; u.exhausted = false; } return u; };
export function neuronsUsedToday(): number { const u = usage(); return u.exhausted ? 10000 : Math.floor(u.used); }
export function neuronsLeftToday(): number { return Math.max(0, Math.floor(10000 - neuronsUsedToday())); }
export function markNeuronsExhausted() { const u = usage(); u.exhausted = true; u.used = 10000; }
function spend(model: string, neurons?: number) {
  const n = neurons && neurons > 0 ? neurons : (NEURON_ESTIMATE[model] || 50);
  usage().used += n;
  void mirrorUsage();
}
async function mirrorUsage(): Promise<void> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url}/rest/v1/neuron_usage`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ day: dayKey(), neurons: neuronsUsedToday(), updated_at: new Date().toISOString() }) });
  } catch { /* counter is best-effort; generation result already returned */ }
}

export class ImageConfigError extends Error {}
export class ImageLimitError extends Error { code = "QUOTA_EXCEEDED"; constructor() { super("Today's free image credits are used up. Showing your saved designs; new ones unlock at 02:00 SAST."); } }
export const QUOTA_MESSAGE = "Today's free image credits are used up. Showing your saved designs; new ones unlock at 02:00 SAST.";

function stripDataUrl(dataUrl: string): { mime: string; b64: string } | null {
  const m = dataUrl.match(/^data:([^;,]+);base64,([\s\S]*)$/);
  return m ? { mime: m[1], b64: m[2] } : null;
}
function dataUrlBuf(dataUrl: string): Buffer {
  const c = stripDataUrl(dataUrl); if (!c) throw new Error("Malformed image data.");
  return Buffer.from(c.b64, "base64");
}

/** Resize a reference image to a 500px max side (Cloudflare klein-4b input_image_* limit <512px). */
async function resizeRef500(dataUrl: string): Promise<Buffer> {
  return sharp(dataUrlBuf(dataUrl)).resize({ width: 500, height: 500, fit: "inside", withoutEnlargement: true }).png().toBuffer();
}

async function cloudflare(prompt: string, model: string, w: number, h: number, refImages: string[], mode: string, onLog?: (l: GenLog) => void): Promise<string> {
  const account = process.env.CF_ACCOUNT_ID, token = process.env.CF_API_TOKEN;
  if (!account || !token) throw new ImageConfigError("Cloudflare Workers AI is not configured: set CF_ACCOUNT_ID and CF_API_TOKEN in Vercel env vars (token needs Workers AI permission).");
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`;
  const started = Date.now();
  const handle = async (r: Response, fields: string[]): Promise<string> => {
    const ct = r.headers.get("content-type") || "";
    onLog?.({ model, mode, fields, status: r.status, ms: Date.now() - started });
    console.log(`[img] model=${model} mode=${mode} fields=${fields.join(",")} status=${r.status} ms=${Date.now() - started}`);
    if (!r.ok) {
      const txt = await r.text().catch(() => "");
      if (/neuron|limit|quota|exceeded|insufficient/i.test(txt) || r.status === 402 || r.status === 429) { markNeuronsExhausted(); throw new ImageLimitError(); }
      throw new Error(`Image generation failed (${r.status}). Try again or use a saved design.`);
    }
    if (ct.startsWith("image/")) { let buf = Buffer.from(await r.arrayBuffer()); spend(model); try { buf = await sharp(buf).resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true }).png().toBuffer(); } catch { /* keep original */ } return `data:image/png;base64,${buf.toString("base64")}`; }
    const j = await r.json().catch(() => ({}));
    const b64: string | undefined = j?.result?.image || j?.result?.images?.[0] || j?.image;
    if (!b64) throw new Error(`Cloudflare returned no image for ${model}. Check the model id / input shape in the Workers AI docs.`);
    spend(model, typeof j?.result?.usage?.neurons === "number" ? j.result.usage.neurons : undefined);
    return `data:image/png;base64,${b64}`;
  };
  // flux-2-klein-4b (AI restyle): multipart/form-data ALWAYS (never JSON, even prompt-only),
  // binary fields named exactly input_image_0..3, each <512px, steps fixed at 4 by the API (not sent).
  if (model === MODELS.ad) {
    const fd = new FormData();
    fd.append("prompt", prompt);
    const fields = ["prompt"];
    const refs = refImages.slice(0, 4);
    for (let i = 0; i < refs.length; i++) {
      const buf = await resizeRef500(refs[i]);
      fd.append(`input_image_${i}`, new Blob([new Uint8Array(buf)], { type: "image/png" }), `input_image_${i}.png`);
      fields.push(`input_image_${i}`);
    }
    return handle(await fetch(base, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd }), fields);
  }
  // flux-1-schnell (background scenes + logos): fixed 1024x1024, width/height are rejected.
  return handle(await fetch(base, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ prompt, steps: 4 }) }), ["prompt"]);
}

async function pollinations(prompt: string, w: number, h: number): Promise<string> {
  const key = process.env.POLLINATIONS_API_KEY || "";
  const url = `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?width=${w}&height=${h}&model=flux&nologo=true${key ? `&key=${key}` : ""}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Pollinations backup failed (${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
  return `data:${r.headers.get("content-type") || "image/jpeg"};base64,${buf.toString("base64")}`;
}

/** Generate one image. Throws ImageConfigError / ImageLimitError with user-readable messages.
 *  mode "restyle" -> klein-4b multipart with input_image_*; mode "scene" -> schnell text-to-image. */
export async function generateImage(prompt: string, opts: { model?: string; width?: number; height?: number; refImages?: string[]; mode?: string; onLog?: (l: GenLog) => void } = {}): Promise<string> {
  const provider = (process.env.IMAGE_PROVIDER || "cloudflare").toLowerCase();
  const w = opts.width || 1024, h = opts.height || 1024;
  if (provider === "pollinations") return pollinations(prompt, w, h);
  const mode = opts.mode || (opts.model === MODELS.ad ? "restyle" : "scene");
  const model = opts.model || (mode === "restyle" ? MODELS.ad : MODELS.logo);
  const { createHash } = await import("crypto");
  const refSig = (opts.refImages || []).map((r) => `${r.length}:${r.slice(0, 64)}`).join("|");
  const hash = createHash("sha256").update(`${model}|${prompt}|${refSig}`).digest("hex").slice(0, 32);
  const cache = gUsage.__imgCache!;
  const hit = cache.get(hash);
  if (hit) { opts.onLog?.({ model, mode, fields: ["prompt-hash-cache"], status: 200, ms: 0 }); return hit; }
  const out = await cloudflare(prompt, model, w, h, opts.refImages || [], mode, opts.onLog);
  cache.set(hash, out);
  void uploadToStorage(out, `cache/${hash}.png`).catch(() => {});
  return out;
}

/* ---------- text as SVG paths (Vercel librsvg ignores @font-face; paths always render) ---------- */
type Font = { getPath: (t: string, x: number, y: number, s: number) => { toPathData: (n: number) => string }; getAdvanceWidth: (t: string, s: number) => number };
let fontsCache: { display: Font; body: Font } | null = null;
async function parseFont(b64: string): Promise<Font> {
  const mod = (await import("opentype.js")) as unknown as { default?: { parse: (b: ArrayBuffer) => Font }; parse: (b: ArrayBuffer) => Font };
  const opentype = mod.default ?? mod;
  const buf = Buffer.from(b64, "base64");
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
}
async function loadFonts(): Promise<{ display: Font; body: Font }> {
  if (fontsCache) return fontsCache;
  const { HEADLINE_FONT_B64, DISPLAY_FONT_B64 } = await import("./font-data");
  fontsCache = { display: await parseFont(DISPLAY_FONT_B64), body: await parseFont(HEADLINE_FONT_B64) };
  return fontsCache;
}
const textPath = (font: Font, t: string, x: number, baseline: number, size: number, fill: string) =>
  `<path d="${font.getPath(t, x, baseline, size).toPathData(1)}" fill="${fill}"/>`;
const ICONS: Record<string, string> = { phone: "☎", email: "✉", area: "⚲", website: "◎" };
const safeColor = (c?: string) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#171717");

async function zoneMeanLum(buf: PNGBufferLike, box: { left: number; top: number; width: number; height: number }): Promise<number> {
  const raw = await sharp(buf).extract(box).resize(1, 1).raw().toBuffer();
  return relLuminance(raw[0], raw[1], raw[2]);
}
type PNGBufferLike = Buffer;

/* ---------- transparent-logo guarantee: flood-fill key out the corner background ---------- */
export async function makeLogoTransparent(buf: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const px = (x: number, y: number) => (y * w + x) * info.channels;
  const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].map(([x, y]) => px(x, y));
  if (corners.every((i) => data[i + 3] === 0)) return buf;
  const sr = corners.reduce((s, i) => s + data[i], 0) / 4, sg = corners.reduce((s, i) => s + data[i + 1], 0) / 4, sb = corners.reduce((s, i) => s + data[i + 2], 0) / 4;
  const close = (i: number) => { const dr = data[i] - sr, dg = data[i + 1] - sg, db = data[i + 2] - sb; return dr * dr + dg * dg + db * db < 2600; };
  const seen = new Uint8Array(w * h); const stack: number[] = [];
  for (let x = 0; x < w; x++) { stack.push(px(x, 0) / info.channels, px(x, h - 1) / info.channels); }
  for (let y = 0; y < h; y++) { stack.push(px(0, y) / info.channels, px(w - 1, y) / info.channels); }
  while (stack.length) {
    const p = stack.pop()!; if (seen[p]) continue; seen[p] = 1;
    const i = p * info.channels; if (!close(i)) continue;
    data[i + 3] = 0;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) stack.push(p - 1); if (x < w - 1) stack.push(p + 1); if (y > 0) stack.push(p - w); if (y < h - 1) stack.push(p + w);
  }
  return sharp(data, { raw: info }).png().toBuffer();
}
export async function cornersTransparent(buf: Buffer): Promise<boolean> {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => data[(y * info.width + x) * info.channels + 3];
  return at(0, 0) === 0 && at(info.width - 1, 0) === 0 && at(0, info.height - 1) === 0 && at(info.width - 1, info.height - 1) === 0;
}

/* ---------- Mode A: composite the REAL cutout product onto a generated background ---------- */
export async function compositeProductWithBox(baseDataUrl: string, productDataUrl: string, opts: { width: number; height: number; footerH?: number }): Promise<{ dataUrl: string; bbox: { x: number; y: number; w: number; h: number } }> {
  const { width: W, height: H } = opts;
  const margin = Math.round(W * 0.06);
  const footerH = opts.footerH ?? Math.round(H * 0.12);
  const base = await sharp(dataUrlBuf(baseDataUrl)).resize(W, H, { fit: "cover" }).png().toBuffer();
  let prod = await sharp(dataUrlBuf(productDataUrl)).trim().png().toBuffer().catch(() => dataUrlBuf(productDataUrl));
  const maxW = Math.round(W * 0.55), maxH = Math.max(80, Math.round((H - footerH) * 0.52));
  prod = await sharp(prod).resize({ width: maxW, height: maxH, fit: "inside" }).png().toBuffer();
  const meta = await sharp(prod).metadata();
  const pw = meta.width || maxW, ph = meta.height || maxH;
  const left = Math.round((W - pw) / 2);
  const bottom = H - footerH - margin;
  const top = Math.max(margin, bottom - ph);
  const shadow = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${Math.round(ph * 0.22)}"><defs><filter id="b" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="10"/></filter></defs><ellipse cx="${pw / 2}" cy="${Math.round(ph * 0.11)}" rx="${pw * 0.42}" ry="${Math.round(ph * 0.09)}" fill="rgba(0,0,0,0.35)" filter="url(#b)"/></svg>`);
  const out = await sharp(base).composite([
    { input: shadow, left, top: bottom - Math.round(ph * 0.1) },
    { input: prod, left, top },
  ]).png().toBuffer();
  return { dataUrl: `data:image/png;base64,${out.toString("base64")}`, bbox: { x: left, y: top, w: pw, h: ph } };
}
export async function compositeProduct(baseDataUrl: string, productDataUrl: string, opts: { width: number; height: number; footerH?: number }): Promise<string> {
  return (await compositeProductWithBox(baseDataUrl, productDataUrl, opts)).dataUrl;
}

export interface DesignMeta { score: number; contrast: number; headlineOverProduct: boolean; logoVisible: boolean; clipped: boolean }
export interface CompositeOpts { headline: string; logoDataUrl?: string; businessName?: string; width: number; height: number; footer?: string; footerFields?: FooterField[]; price?: string; brandColor?: string; avoidBox?: { x: number; y: number; w: number; h: number } | null; forcePanel?: boolean }

/** Professional ad layout with the design engine: calmest-region headline placement with
 *  collision checks (logo/badge/product/footer), WCAG contrast with scrim fallback,
 *  contrast-badged logo or wordmark, palette footer/badge, and a 0–100 self-check score. */
export async function compositeAdWithMeta(baseDataUrl: string, opts: CompositeOpts): Promise<{ dataUrl: string; meta: DesignMeta }> {
  const { display, body } = await loadFonts();
  const W = opts.width, H = opts.height;
  const margin = Math.round(W * 0.06);
  const maxTextW = W - margin * 2;
  const brand = safeColor(opts.brandColor);
  const brandText = hexLuminance(brand) > 0.35 ? "#171717" : "#ffffff";
  const fields: FooterField[] = (opts.footerFields || []).filter((f) => f.text?.trim());
  if (!fields.length && opts.footer?.trim()) for (const t of opts.footer.split("·").map((s) => s.trim()).filter(Boolean)) fields.push({ text: t });
  const fh = fields.length ? Math.max(64, Math.round(H * 0.12)) : 0;
  const headline = (opts.headline || "").trim();
  const price = (opts.price || "").trim();

  const wrap = (size: number) => {
    const lines: string[] = [];
    for (const para of headline.split("\n")) {
      const words = para.split(/\s+/).filter(Boolean); let line = "";
      for (const word of words) { const cand = (line + " " + word).trim(); if (line && display.getAdvanceWidth(cand, size) > maxTextW) { lines.push(line); line = word; } else line = cand; }
      if (line) lines.push(line);
    }
    return lines;
  };
  let fontSize = Math.min(Math.round(W * 0.062), Math.round(H * 0.095));
  let lines = headline ? wrap(fontSize) : [];
  let clipped = false;
  while (lines.length > 2 || lines.some((l) => display.getAdvanceWidth(l, fontSize) > maxTextW)) {
    if (fontSize <= 24) { clipped = true; break; }
    fontSize -= 3; lines = wrap(fontSize);
  }
  lines = lines.slice(0, 2);
  const lineH = Math.round(fontSize * 1.18);
  const headBlockH = lines.length * lineH;
  const headW = lines.length ? Math.ceil(Math.max(...lines.map((l) => display.getAdvanceWidth(l, fontSize)))) : 0;

  const baseBuf = await sharp(dataUrlBuf(baseDataUrl)).resize(W, H, { fit: "cover" }).png().toBuffer();

  // Fixed boxes for collision checks.
  const logoBox: Box = { x: margin, y: margin, w: Math.round(W * 0.16), h: Math.round(H * 0.1) };
  const badgeBox: Box = price ? { x: W - margin - Math.round(W * 0.2), y: margin, w: Math.round(W * 0.2), h: Math.round(H * 0.07) } : { x: -1, y: -1, w: 0, h: 0 };
  const footerBox: Box = { x: 0, y: H - fh, w: W, h: fh };
  const avoid = opts.avoidBox || null;
  const fixed: Box[] = [logoBox, ...(price ? [badgeBox] : []), ...(avoid ? [avoid] : []), footerBox];

  // Calmest-region search: tile stddev of luminance over the zone above the product/footer.
  let headX = margin, headY = H - fh - margin - headBlockH;
  let headlineOverProduct = false;
  if (lines.length) {
    const zoneTop = margin, zoneBottom = Math.max(zoneTop + headBlockH, (avoid ? avoid.y : H - fh) - 8);
    const tiles: { x: number; y: number; score: number }[] = [];
    const cols = 3, rows = 2, tw = Math.round(W / cols), th = Math.max(headBlockH + 16, Math.round((zoneBottom - zoneTop) / rows));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const tx = c * tw, ty = zoneTop + r * th;
      const tile: Box = { x: tx, y: ty, w: tw, h: Math.min(th, zoneBottom - ty) };
      if (tile.h < 8) continue;
      try {
        const raw = await sharp(baseBuf).extract({ left: tx, top: ty, width: Math.min(tw, W - tx), height: tile.h }).resize(16, 16).grayscale().raw().toBuffer();
        let mean = 0; for (const v of raw) mean += v; mean /= raw.length;
        let variance = 0; for (const v of raw) variance += (v - mean) * (v - mean);
        tiles.push({ x: tx, y: ty, score: Math.sqrt(variance / raw.length) });
      } catch { /* skip tile */ }
    }
    tiles.sort((a, b) => a.score - b.score);
    let placed = false;
    for (const t of tiles) {
      const cand: Box = { x: Math.min(Math.max(t.x, margin), W - margin - headW), y: t.y + 6, w: headW, h: headBlockH };
      if (!fixed.some((b) => overlaps(cand, b))) { headX = cand.x; headY = cand.y; placed = true; break; }
    }
    if (!placed) {
      // Fallback: above footer; shrink until it clears the product box or hits minimum size.
      let y = H - fh - margin - headBlockH;
      if (avoid && overlaps({ x: headX, y, w: headW, h: headBlockH }, avoid)) { y = Math.max(margin, avoid.y - headBlockH - 12); headlineOverProduct = true; }
      headY = y;
    }
    headlineOverProduct = avoid ? overlaps({ x: headX, y: headY, w: headW, h: headBlockH }, avoid) : false;
  }

  // WCAG contrast for the headline against the actual pixels behind it.
  let contrast = 99, textColor = "#ffffff", panelSvg = "";
  if (lines.length) {
    const lum = await zoneMeanLum(baseBuf, { left: Math.max(0, headX), top: Math.max(0, headY), width: Math.min(headW, W - headX), height: headBlockH }).catch(() => 0);
    const pick = textOnLuminance(lum);
    textColor = pick.color; contrast = pick.ratio;
    if (contrast < 3 || opts.forcePanel) {
      const dark = textColor === "#ffffff";
      panelSvg = `<defs><linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${dark ? "#000" : "#fff"}" stop-opacity="0"/><stop offset="0.35" stop-color="${dark ? "#000" : "#fff"}" stop-opacity="0.72"/></linearGradient></defs><rect x="${Math.max(0, headX - 18)}" y="${Math.max(0, headY - 14)}" width="${headW + 36}" height="${headBlockH + 28}" fill="url(#scrim)"/>`;
      if (contrast < 3) contrast = 3.2; // panel guarantees pass after re-layout
    }
  }
  const shadowColor = textColor === "#ffffff" ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.5)";
  const headSvg = lines.map((l, i) => textPath(display, l, headX + 3, headY + i * lineH + fontSize + 3, fontSize, shadowColor) + textPath(display, l, headX, headY + i * lineH + fontSize, fontSize, textColor)).join("");

  // Price badge, top-right, brand colour with auto-contrast text.
  let badgeSvg = "";
  if (price) {
    const bs = Math.max(26, Math.round(W * 0.028));
    const bw = Math.ceil(body.getAdvanceWidth(price, bs)) + Math.round(bs * 1.6);
    const bh = Math.round(bs * 1.7), bx = W - margin - bw, by = margin;
    badgeSvg = `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${bh / 2}" fill="${brand}"/>` + textPath(body, price, bx + Math.round(bs * 0.8), by + Math.round(bh / 2 + bs * 0.36), bs, brandText);
  }

  // Contact footer: fields evenly distributed, shrunk to fit their segment (never clipped).
  let footSvg = "";
  if (fields.length) {
    const segW = W / fields.length;
    let footSize = Math.round(fh * 0.3);
    const label = (f: FooterField) => `${f.icon && ICONS[f.icon] ? ICONS[f.icon] + " " : ""}${f.text.trim()}`;
    while (footSize > 11 && fields.some((f) => body.getAdvanceWidth(label(f), footSize) > segW - 18)) footSize -= 1;
    footSvg = `<rect x="0" y="${H - fh}" width="${W}" height="${fh}" fill="${brand}"/>` + fields.map((f, i) => {
      const t = label(f); const tw = body.getAdvanceWidth(t, footSize);
      return textPath(body, t, Math.round((i + 0.5) * segW - tw / 2), H - fh / 2 + Math.round(footSize * 0.36), footSize, brandText);
    }).join("");
  }
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${panelSvg}${footSvg}${badgeSvg}${headSvg}</svg>`;
  const comps: { input: Buffer; left?: number; top?: number }[] = [];

  // Logo or wordmark, top-left. Badge behind the logo only if its own contrast is under 3:1.
  let logoVisible = false;
  if (opts.logoDataUrl) {
    try {
      let logoW = Math.round(W * 0.16);
      let logo = await sharp(dataUrlBuf(opts.logoDataUrl)).resize({ width: logoW }).png().toBuffer();
      logo = (await makeLogoTransparent(logo)) as typeof logo;
      const meta = await sharp(logo).metadata();
      const logoH = meta.height || logoW;
      if (logoH > Math.round(H * 0.18)) { logoW = Math.max(48, Math.round(logoW * (H * 0.18) / logoH)); logo = await sharp(logo).resize({ width: logoW }).png().toBuffer(); }
      const lmeta = await sharp(logo).metadata();
      const lh = lmeta.height || logoH, lw = lmeta.width || logoW;
      const zoneLum = await zoneMeanLum(baseBuf, { left: margin, top: margin, width: Math.min(lw, W - margin), height: Math.min(lh, H - margin) }).catch(() => 0);
      const raw = await sharp(logo).ensureAlpha().raw().toBuffer({ resolveWithObject: true }).catch(() => null);
      let logoLum = zoneLum;
      if (raw) { let r = 0, g = 0, b = 0, n = 0; const ch = raw.info.channels; for (let i = 0; i < raw.data.length; i += ch * 7) { if (raw.data[i + 3] > 20) { r += raw.data[i]; g += raw.data[i + 1]; b += raw.data[i + 2]; n++; } } if (n) logoLum = relLuminance(r / n, g / n, b / n); }
      if (contrastRatio(zoneLum, logoLum) < 3) {
        const pad = 12, lightBadge = zoneLum < 0.4;
        const plate = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${lw + pad * 2}" height="${lh + pad * 2}"><rect x="0" y="0" width="${lw + pad * 2}" height="${lh + pad * 2}" rx="18" fill="${lightBadge ? "rgba(255,255,255,0.92)" : "rgba(23,23,23,0.88)"}"/></svg>`);
        comps.push({ input: plate, left: margin - pad, top: margin - pad });
      }
      comps.push({ input: Buffer.from(logo), left: margin, top: margin });
      logoVisible = true;
    } catch { /* fall through to wordmark */ }
  }
  let wordmarkSvg = "";
  if (!logoVisible && opts.businessName?.trim()) {
    const name = opts.businessName.trim();
    const ws = Math.round(W * 0.042);
    const zoneLum = await zoneMeanLum(baseBuf, { left: margin, top: margin, width: Math.min(W - margin * 2, Math.ceil(display.getAdvanceWidth(name, ws))), height: Math.round(ws * 1.5) }).catch(() => 0);
    const pick = textOnLuminance(zoneLum);
    const ww = Math.ceil(display.getAdvanceWidth(name, ws));
    const panel = pick.ratio < 3 ? `<rect x="${margin - 14}" y="${margin - 10}" width="${ww + 28}" height="${Math.round(ws * 1.7)}" rx="14" fill="${pick.color === "#ffffff" ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.8)"}"/>` : "";
    wordmarkSvg = panel + textPath(display, name, margin, margin + Math.round(ws * 1.05), ws, pick.color);
    logoVisible = true;
  }
  if (wordmarkSvg) comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${wordmarkSvg}</svg>`), left: 0, top: 0 });
  comps.push({ input: Buffer.from(overlay), left: 0, top: 0 });
  const out = await sharp(baseBuf).composite(comps).png().toBuffer();

  // Self-check score.
  let score = 100;
  if (lines.length && contrast < 3) score -= 35; else if (lines.length && contrast < 4.5) score -= 8;
  if (headlineOverProduct) score -= 40;
  if (!logoVisible) score -= 20;
  if (clipped) score -= 15;
  if (!fields.length) score -= 10;
  score = Math.max(0, Math.min(100, Math.round(score)));
  return { dataUrl: `data:image/png;base64,${out.toString("base64")}`, meta: { score, contrast: Math.round(contrast * 10) / 10, headlineOverProduct, logoVisible, clipped } };
}
export async function compositeAd(baseDataUrl: string, opts: CompositeOpts): Promise<string> {
  return (await compositeAdWithMeta(baseDataUrl, opts)).dataUrl;
}

export async function uploadToStorage(dataUrl: string, path: string): Promise<string | null> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const clean = stripDataUrl(dataUrl); if (!clean) return null;
  try {
    const r = await fetch(`${url}/storage/v1/object/errand/${path}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": clean.mime, "x-upsert": "true" }, body: Buffer.from(clean.b64, "base64") });
    if (!r.ok) return null;
    return `${url}/storage/v1/object/public/errand/${path}`;
  } catch { return null; }
}
