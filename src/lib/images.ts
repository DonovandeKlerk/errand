import sharp from "sharp";

/* Image generation behind one function.
   Provider: Cloudflare Workers AI (default) or Pollinations (IMAGE_PROVIDER=pollinations).
   Env (server only): CF_ACCOUNT_ID, CF_API_TOKEN, IMAGE_PROVIDER, POLLINATIONS_API_KEY. */

export const MODELS = {
  logo: "@cf/black-forest-labs/flux-1-schnell",
  ad: "@cf/black-forest-labs/flux-2-klein-4b",
} as const;

/* Neuron estimates per image (Cloudflare bills by steps/resolution; these are planning
   estimates for the daily counter, surfaced in the UI as an estimate). */
const NEURON_ESTIMATE: Record<string, number> = { [MODELS.logo]: 173, [MODELS.ad]: 500 }; // schnell measured: 172.8 neurons/image at 1024px

const dayKey = () => new Date().toISOString().slice(0, 10);
const usage = new Map<string, number>(); // day -> neurons (process-local; mirrored to Supabase when configured)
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

async function cloudflare(prompt: string, model: string, w: number, h: number, refImages: string[]): Promise<string> {
  const account = process.env.CF_ACCOUNT_ID, token = process.env.CF_API_TOKEN;
  if (!account || !token) throw new ImageConfigError("Cloudflare Workers AI is not configured: set CF_ACCOUNT_ID and CF_API_TOKEN in Vercel env vars (token needs Workers AI permission).");
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`;
  const handle = async (r: Response): Promise<string> => {
    const ct = r.headers.get("content-type") || "";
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
  // flux-2-klein-4b is an image-edit model: multipart form with prompt + image (verified against live API).
  if (model === MODELS.ad && refImages.length) {
    const first = stripDataUrl(refImages[0]);
    if (first) {
      const fd = new FormData();
      fd.append("prompt", prompt);
      fd.append("image", new Blob([Buffer.from(first.b64, "base64")], { type: first.mime }), "reference.png");
      return handle(await fetch(base, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd }));
    }
  }
  // flux-1-schnell: fixed 1024x1024, width/height are rejected by its schema.
  const body: Record<string, unknown> = model === MODELS.logo ? { prompt, steps: 4 } : { prompt, steps: 4, width: w, height: h };
  return handle(await fetch(base, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

async function pollinations(prompt: string, w: number, h: number): Promise<string> {
  const key = process.env.POLLINATIONS_API_KEY || "";
  const url = `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?width=${w}&height=${h}&model=flux&nologo=true${key ? `&key=${key}` : ""}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Pollinations backup failed (${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
  return `data:${r.headers.get("content-type") || "image/jpeg"};base64,${buf.toString("base64")}`;
}

/** Generate one image. Throws ImageConfigError / ImageLimitError with user-readable messages. */
export async function generateImage(prompt: string, opts: { model?: string; width?: number; height?: number; refImages?: string[] } = {}): Promise<string> {
  const provider = (process.env.IMAGE_PROVIDER || "cloudflare").toLowerCase();
  const w = opts.width || 1024, h = opts.height || 1024;
  if (provider === "pollinations") return pollinations(prompt, w, h);
  const model = opts.model || MODELS.logo;
  const refs = opts.refImages || [];
  // klein-4b needs a reference image (multipart); without one, schnell text-to-image is the base.
  return cloudflare(prompt, model === MODELS.ad && !refs.length ? MODELS.logo : model, w, h, refs);
}

/** Composite logo (top-left, safe margin), headline (solid white, soft shadow,
 *  safe margins) and a contact footer bar. All text is drawn server-side in ONE
 *  full-canvas SVG overlay with an embedded font, so it renders identically on
 *  Vercel (no system fonts there) and nothing is clipped or misplaced. */
export async function compositeAd(baseDataUrl: string, opts: { headline: string; logoDataUrl?: string; width: number; height: number; footer?: string }): Promise<string> {
  if (!stripDataUrl(baseDataUrl)) throw new Error("Generated ad image was malformed.");
  const { HEADLINE_FONT_B64 } = await import("./font-data");
  // Convert text to SVG paths with opentype.js. librsvg on Vercel ignores @font-face
  // data-URI fonts (renders tofu boxes), so <text> is not portable — paths always render.
  const opentypeMod = (await import("opentype.js")) as unknown as { default?: { parse: (buf: ArrayBuffer) => never }; parse: (buf: ArrayBuffer) => never };
  const opentype = opentypeMod.default ?? opentypeMod;
  const fontBuf = Buffer.from(HEADLINE_FONT_B64, "base64");
  const font = opentype.parse(fontBuf.buffer.slice(fontBuf.byteOffset, fontBuf.byteOffset + fontBuf.byteLength) as ArrayBuffer) as unknown as { getPath: (t: string, x: number, y: number, s: number) => { toPathData: (n: number) => string }; getAdvanceWidth: (t: string, s: number) => number };
  const textPath = (t: string, x: number, baseline: number, size: number, fill: string) => `<path d="${font.getPath(t, x, baseline, size).toPathData(1)}" fill="${fill}"/>`;
  const W = opts.width, H = opts.height;
  const margin = Math.round(W * 0.05);
  const footerText = (opts.footer || "").trim();
  const fh = footerText ? Math.max(64, Math.round(H * 0.085)) : 0;
  const headline = (opts.headline || "").trim();
  const fontSize = Math.round(W * 0.062);
  const lineH = Math.round(fontSize * 1.18);
  const maxTextW = W - margin * 2;
  const wrapped: string[] = [];
  for (const para of headline.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean); let line = "";
    for (const w of words) { const cand = (line + " " + w).trim(); if (line && font.getAdvanceWidth(cand, fontSize) > maxTextW) { wrapped.push(line); line = w; } else line = cand; }
    if (line) wrapped.push(line);
  }
  const lines = wrapped.slice(0, 3);
  const headBlockH = lines.length * lineH;
  const headY = H - fh - margin - headBlockH;
  const headSvg = lines.map((l, i) => textPath(l, margin + 3, headY + i * lineH + fontSize + 3, fontSize, "rgba(0,0,0,0.45)") + textPath(l, margin, headY + i * lineH + fontSize, fontSize, "#ffffff")).join("");
  // Dark scrim behind the headline so white text stays readable over light photos (e.g. a white tablecloth).
  const headW = Math.min(maxTextW, Math.ceil(Math.max(0, ...lines.map((l) => font.getAdvanceWidth(l, fontSize))))) + 32;
  const scrimSvg = lines.length ? `<rect x="${margin - 16}" y="${headY - 14}" width="${headW}" height="${headBlockH + 28}" rx="18" fill="rgba(0,0,0,0.55)"/>` : "";
  // Shrink footer text to fit the bar instead of clipping long contact lines.
  let footSize = Math.round(fh * 0.32);
  while (footSize > 12 && font.getAdvanceWidth(footerText, footSize) > maxTextW) footSize -= 1;
  const footSvg = footerText ? `<rect x="0" y="${H - fh}" width="${W}" height="${fh}" fill="#171717"/>` + textPath(footerText, margin, H - fh / 2 + Math.round(footSize * 0.36), footSize, "#ffffff") : "";
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${footSvg}${scrimSvg}${headSvg}</svg>`;
  const comps: { input: Buffer; left?: number; top?: number; gravity?: string }[] = [];
  if (opts.logoDataUrl) {
    try {
      const logoW = Math.round(W * 0.2);
      const lc = stripDataUrl(opts.logoDataUrl); if (!lc) throw new Error("bad logo");
      const meta = await sharp(Buffer.from(lc.b64, "base64")).metadata();
      const logo = await sharp(Buffer.from(lc.b64, "base64")).resize({ width: logoW }).png().toBuffer();
      const logoH = meta.height && meta.width ? Math.round((logoW * meta.height) / meta.width) : logoW;
      // Soft backing plate sized to the logo so dark logos stay readable over busy/dark photos.
      const pad = 12;
      const plate = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${logoW + pad * 2}" height="${logoH + pad * 2}"><rect x="0" y="0" width="${logoW + pad * 2}" height="${logoH + pad * 2}" rx="16" fill="rgba(255,255,255,0.88)"/></svg>`);
      comps.push({ input: plate, left: margin - pad, top: margin - pad });
      comps.push({ input: logo, left: margin, top: margin });
    } catch { /* logo optional */ }
  }
  comps.push({ input: Buffer.from(overlay), left: 0, top: 0 });
  const baseClean = stripDataUrl(baseDataUrl); if (!baseClean) throw new Error("Generated ad image was malformed.");
  const out = await sharp(Buffer.from(baseClean.b64, "base64")).resize(W, H, { fit: "cover" }).composite(comps).png().toBuffer();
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
