/* Smart ad design engine: pure helpers used by the ad route + compositor.
   Colour/contrast math follows WCAG 2.x relative luminance. */

export function relLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
export function contrastRatio(l1: number, l2: number): number {
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}
export const WHITE_L = relLuminance(255, 255, 255);
export const BLACK_L = relLuminance(23, 23, 23); // #171717
export function textOnLuminance(bgLum: number): { color: string; ratio: number } {
  const w = contrastRatio(bgLum, WHITE_L), b = contrastRatio(bgLum, BLACK_L);
  return w >= b ? { color: "#ffffff", ratio: w } : { color: "#171717", ratio: b };
}
export function hexLuminance(hex: string): number {
  const m = hex.match(/^#([0-9a-fA-F]{6})$/); if (!m) return 0;
  const n = parseInt(m[1], 16);
  return relLuminance((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/** Price sense: baked goods are each / per loaf / per dozen / per box — never /kg
 *  for cookies unless the user explicitly set it. No decimals unless needed. */
export function formatPrice(price: string | undefined, unit: string | undefined, productName: string | undefined): string {
  const raw = (price || "").trim(); if (!raw) return "";
  const num = parseFloat(raw.replace(/[^0-9.]/g, ""));
  if (isNaN(num)) return raw;
  const amount = Number.isInteger(num) ? String(num) : (Math.round(num * 100) / 100).toString().replace(/\.?0+$/, "");
  let u = (unit || "").trim().toLowerCase();
  const baked = /(cookie|biscuit|rusk|muffin|cake|loaf|bread|croissant|bun|scone|tart|pie)/i.test(productName || "");
  if (baked && /(^|\/)kg\b|per kg|kg/.test(u) && u !== "per kg requested") u = "";
  if (!u || u === "each") return u === "each" && baked ? `R${amount} each` : `R${amount}`;
  if (u.startsWith("per ")) return `R${amount} ${u}`;
  if (["loaf", "dozen", "box", "pack", "each"].includes(u)) return `R${amount} ${u === "each" ? "each" : "per " + u}`;
  return `R${amount} ${u}`;
}

/** 4 headline angles, 3–7 words, specific to the product. */
export function headlineAngles(productName: string | undefined, priceBadge: string): string[] {
  const short = (productName || "market favourite").trim().split(/\s+/).slice(0, 3).join(" ") || "market favourite";
  const priceAngle = priceBadge ? `${priceBadge.replace(/^R/, "Only R").replace(/ per (.+)$/, "")} — this Saturday` : "Market-day price, this Saturday";
  const cap7 = (s: string) => s.split(/\s+/).slice(0, 7).join(" ");
  return [
    cap7(`${short}, baked this morning`),           // product hero
    cap7(priceAngle),                                // offer / price
    cap7("Saturday market favourite, still warm"),   // occasion
    cap7("Home-baked in small weekend batches"),     // story
  ];
}

export interface Box { x: number; y: number; w: number; h: number }
export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
