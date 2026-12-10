import sharp from "sharp";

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
const usage = new Map<string, number>();
export function neuronsUsedToday(): number { return usage.get(dayKey()) || 0; }
export function neuronsLeftToday(): number { return Math.max(0, 10000 - neuronsUsedToday()); }
function spend(model: string, neurons?: number) {
  const n = neurons && neurons > 0 ? neurons : (NEURON_ESTIMATE[model] || 50);
  usage.set(dayKey(), neuronsUsedToday() + n);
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
export class ImageLimitError extends Error {}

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
      if (/neuron|limit|quota|exceeded|insufficient/i.test(txt) || r.status === 402 || r.status === 429)
        throw new ImageLimitError(`Cloudflare daily free-tier limit reached (resets 00:00 UTC). ${txt.slice(0, 180)}`);
      throw new Error(`Cloudflare image model failed (${r.status}): ${txt.slice(0, 200)}`);
    }
    if (ct.startsWith("image/")) { const buf = Buffer.from(await r.arrayBuffer()); spend(model); return `data:${ct};base64,${buf.toString("base64")}`; }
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
  return cloudflare(prompt, model, w, h, opts.refImages || [], mode, opts.onLog);
}

/* ---------- text as SVG paths (Vercel librsvg ignores @font-face; paths always render) ---------- */
type Font = { getPath: (t: string, x: number, y: number, s: number) => { toPathData: (n: number) => string }; getAdvanceWidth: (t: string, s: number) => number };
let fontCache: Font | null = null;
async function loadFont(): Promise<Font> {
  if (fontCache) return fontCache;
  const { HEADLINE_FONT_B64 } = await import("./font-data");
  const mod = (await import("opentype.js")) as unknown as { default?: { parse: (b: ArrayBuffer) => Font }; parse: (b: ArrayBuffer) => Font };
  const opentype = mod.default ?? mod;
  const buf = Buffer.from(HEADLINE_FONT_B64, "base64");
  fontCache = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  return fontCache;
}
const textPath = (font: Font, t: string, x: number, baseline: number, size: number, fill: string) =>
  `<path d="${font.getPath(t, x, baseline, size).toPathData(1)}" fill="${fill}"/>`;
const ICONS: Record<string, string> = { phone: "☎", email: "✉", area: "⚲", website: "◎" };
const safeColor = (c?: string) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "#171717");

/* ---------- transparent-logo guarantee: flood-fill key out the corner background ---------- */
export async function makeLogoTransparent(buf: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const px = (x: number, y: number) => (y * w + x) * info.channels;
  const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].map(([x, y]) => px(x, y));
  if (corners.every((i) => data[i + 3] === 0)) return buf; // already transparent corners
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
export async function compositeProduct(baseDataUrl: string, productDataUrl: string, opts: { width: number; height: number; footerH?: number }): Promise<string> {
  const { width: W, height: H } = opts;
  const margin = Math.round(W * 0.06);
  const footerH = opts.footerH ?? Math.round(H * 0.12);
  const base = await sharp(dataUrlBuf(baseDataUrl)).resize(W, H, { fit: "cover" }).png().toBuffer();
  // Trim transparent borders so placement matches what the user sees.
  let prod = await sharp(dataUrlBuf(productDataUrl)).trim().png().toBuffer().catch(() => dataUrlBuf(productDataUrl));
  const maxW = Math.round(W * 0.55), maxH = Math.max(80, Math.round((H - footerH) * 0.52));
  prod = await sharp(prod).resize({ width: maxW, height: maxH, fit: "inside" }).png().toBuffer();
  const meta = await sharp(prod).metadata();
  const pw = meta.width || maxW, ph = meta.height || maxH;
  const left = Math.round((W - pw) / 2);
  const bottom = H - footerH - margin; // sits in the lower third, above the footer
  const top = bottom - ph;
  const shadow = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${Math.round(ph * 0.22)}"><defs><filter id="b" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="10"/></filter></defs><ellipse cx="${pw / 2}" cy="${Math.round(ph * 0.11)}" rx="${pw * 0.42}" ry="${Math.round(ph * 0.09)}" fill="rgba(0,0,0,0.35)" filter="url(#b)"/></svg>`);
  const out = await sharp(base).composite([
    { input: shadow, left, top: bottom - Math.round(ph * 0.1) },
    { input: prod, left, top: Math.max(margin, top) },
  ]).png().toBuffer();
  return `data:image/png;base64,${out.toString("base64")}`;
}

/** Professional ad layout, all server-side with sharp. Never clipped: logo top-left at 6% margin,
 *  headline max 2 lines auto-shrunk with contrast-picked colour, optional price badge top-right,
 *  brand-colour contact footer (12% height) with fields laid out evenly. */
export async function compositeAd(baseDataUrl: string, opts: { headline: string; logoDataUrl?: string; width: number; height: number; footer?: string; footerFields?: FooterField[]; price?: string; brandColor?: string }): Promise<string> {
  const font = await loadFont();
  const W = opts.width, H = opts.height;
  const margin = Math.round(W * 0.06);
  const maxTextW = W - margin * 2;
  const brand = safeColor(opts.brandColor);
  const fields: FooterField[] = (opts.footerFields || []).filter((f) => f.text?.trim());
  if (!fields.length && opts.footer?.trim()) for (const t of opts.footer.split("·").map((s) => s.trim()).filter(Boolean)) fields.push({ text: t });
  const fh = fields.length ? Math.max(64, Math.round(H * 0.12)) : 0;
  const headline = (opts.headline || "").trim();

  const wrap = (size: number) => {
    const lines: string[] = [];
    for (const para of headline.split("\n")) {
      const words = para.split(/\s+/).filter(Boolean); let line = "";
      for (const word of words) { const cand = (line + " " + word).trim(); if (line && font.getAdvanceWidth(cand, size) > maxTextW) { lines.push(line); line = word; } else line = cand; }
      if (line) lines.push(line);
    }
    return lines;
  };
  let fontSize = Math.min(Math.round(W * 0.062), Math.round(H * 0.095));
  let lines = wrap(fontSize);
  while ((lines.length > 2 || lines.some((l) => font.getAdvanceWidth(l, fontSize) > maxTextW)) && fontSize > 24) { fontSize -= 3; lines = wrap(fontSize); }
  lines = lines.slice(0, 2);
  const lineH = Math.round(fontSize * 1.18);
  const headBlockH = lines.length * lineH;
  const headY = H - fh - margin - headBlockH;

  const baseBuf = await sharp(dataUrlBuf(baseDataUrl)).resize(W, H, { fit: "cover" }).png().toBuffer();
  // Auto contrast: sample the headline zone's mean luminance.
  let textColor = "#ffffff", shadowColor = "rgba(0,0,0,0.45)";
  if (lines.length) {
    try {
      const zone = await sharp(baseBuf).extract({ left: margin, top: Math.max(0, headY), width: Math.max(1, W - margin * 2), height: Math.max(1, headBlockH) }).resize(1, 1).raw().toBuffer();
      const lum = (0.299 * zone[0] + 0.587 * zone[1] + 0.114 * zone[2]) / 255;
      if (lum > 0.6) { textColor = "#171717"; shadowColor = "rgba(255,255,255,0.55)"; }
    } catch { /* default white */ }
  }
  const headSvg = lines.map((l, i) => textPath(font, l, margin + 3, headY + i * lineH + fontSize + 3, fontSize, shadowColor) + textPath(font, l, margin, headY + i * lineH + fontSize, fontSize, textColor)).join("");

  // Price badge, top-right.
  let badgeSvg = "";
  const price = (opts.price || "").trim();
  if (price) {
    const bs = Math.max(26, Math.round(W * 0.028));
    const bw = Math.ceil(font.getAdvanceWidth(price, bs)) + Math.round(bs * 1.6);
    const bh = Math.round(bs * 1.7), bx = W - margin - bw, by = margin;
    badgeSvg = `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${bh / 2}" fill="${brand}"/>` + textPath(font, price, bx + Math.round(bs * 0.8), by + Math.round(bh / 2 + bs * 0.36), bs, "#ffffff");
  }

  // Contact footer: fields evenly distributed, shrunk to fit their segment.
  let footSvg = "";
  if (fields.length) {
    const segW = W / fields.length;
    let footSize = Math.round(fh * 0.3);
    const label = (f: FooterField) => `${f.icon && ICONS[f.icon] ? ICONS[f.icon] + " " : ""}${f.text.trim()}`;
    while (footSize > 11 && fields.some((f) => font.getAdvanceWidth(label(f), footSize) > segW - 18)) footSize -= 1;
    footSvg = `<rect x="0" y="${H - fh}" width="${W}" height="${fh}" fill="${brand}"/>` + fields.map((f, i) => {
      const t = label(f); const tw = font.getAdvanceWidth(t, footSize);
      return textPath(font, t, Math.round((i + 0.5) * segW - tw / 2), H - fh / 2 + Math.round(footSize * 0.36), footSize, "#ffffff");
    }).join("");
  }
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${footSvg}${badgeSvg}${headSvg}</svg>`;
  const comps: { input: Buffer; left?: number; top?: number }[] = [];
  if (opts.logoDataUrl) {
    try {
      let logoW = Math.round(W * 0.2);
      let logo = await sharp(dataUrlBuf(opts.logoDataUrl)).resize({ width: logoW }).png().toBuffer();
      logo = (await makeLogoTransparent(logo)) as typeof logo; // guaranteed transparent corners, no white box
      const meta = await sharp(logo).metadata();
      const logoH = meta.height || logoW;
      if (logoH > Math.round(H * 0.18)) { logoW = Math.max(48, Math.round(logoW * (H * 0.18) / logoH)); logo = await sharp(logo).resize({ width: logoW }).png().toBuffer(); }
      comps.push({ input: Buffer.from(logo), left: margin, top: margin });
    } catch { /* logo optional */ }
  }
  comps.push({ input: Buffer.from(overlay), left: 0, top: 0 });
  const out = await sharp(baseBuf).composite(comps).png().toBuffer();
  return `data:image/png;base64,${out.toString("base64")}`;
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
