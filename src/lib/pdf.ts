import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { BusinessProfile, LedgerLine } from "./programs";
import { SEED_LEDGER, formatMoney, linesForMonth, monthLabel } from "./programs";

/** pdf-lib standard fonts are WinAnsi-only: map common Unicode punctuation to ASCII so downloads never throw (e.g. U+2212 minus in formatted money). */
const PDF_REPL: Record<string, string> = { "\u2212": "-", "\u2013": "-", "\u2014": "-", "\u2018": "'", "\u2019": "'", "\u201C": '"', "\u201D": '"', "\u2022": "-", "\u00B7": "-", "\u2026": "...", "\u00D7": "x", "\u2192": "->", "\u2713": "" };
export function pdfSafe(s: string): string {
  return String(s ?? "").split("").map((ch) => {
    if (PDF_REPL[ch] !== undefined) return PDF_REPL[ch];
    const c = ch.charCodeAt(0);
    return (c >= 32 && c <= 126) || (c >= 160 && c <= 255) ? ch : "";
  }).join("");
}
function txt(page: ReturnType<PDFDocument["addPage"]>, text: string, o: Parameters<typeof page.drawText>[1]) { page.drawText(pdfSafe(text), o); }

function hex(c: string) {
  const m = c.replace("#", "");
  return rgb(parseInt(m.slice(0, 2), 16) / 255, parseInt(m.slice(2, 4), 16) / 255, parseInt(m.slice(4, 6), 16) / 255);
}
function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function initials(name: string) { return name.split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("") || "E"; }

async function baseDoc(p: BusinessProfile, title: string) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const brand = hex(p.brand || "#171717");
  page.drawRectangle({ x: 0, y: 842 - 92, width: 595, height: 92, color: brand });
  let drewLogo = false;
  if (p.logo && p.logo.startsWith("data:image")) {
    try {
      const b64 = p.logo.split(",")[1] || "";
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const img = p.logo.includes("image/png") ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      page.drawImage(img, { x: 42, y: 842 - 78, width: 56, height: 56 });
      drewLogo = true;
    } catch { drewLogo = false; }
  }
  if (!drewLogo) {
    page.drawRectangle({ x: 42, y: 842 - 70, width: 48, height: 48, color: rgb(1, 1, 1), opacity: 0.15 });
    txt(page, initials(p.name), { x: 55, y: 842 - 57, size: 20, font: bold, color: rgb(1, 1, 1) });
  }
  txt(page, p.name, { x: 106, y: 842 - 52, size: 21, font: bold, color: rgb(1, 1, 1) });
  txt(page, p.tradingName || p.industry, { x: 106, y: 842 - 72, size: 11, font, color: rgb(0.85, 0.85, 0.85) });
  txt(page, title, { x: 42, y: 842 - 132, size: 19, font: bold, color: rgb(0.09, 0.09, 0.09) });
  txt(page, `${p.address}  ·  ${p.ownerContact}`, { x: 42, y: 842 - 150, size: 10, font, color: rgb(0.45, 0.45, 0.45) });
  return { doc, page, font, bold };
}

export async function downloadStatement(p: BusinessProfile, extra: LedgerLine[]) {
  const { doc, page, font, bold } = await baseDoc(p, `Income statement — ${monthLabel()}`);
  const lines = linesForMonth([...extra, ...SEED_LEDGER], new Date().getMonth());
  const inc = lines.filter((l) => l.dir === "in").reduce((s, l) => s + l.amount, 0);
  const by = (c: string) => lines.filter((l) => l.category === c && l.dir === "out").reduce((s, l) => s + l.amount, 0);
  const rows: [string, number, boolean][] = [
    ["Sales revenue", inc, false],
    ["Cost of sales (stock)", -by("Stock"), false],
    ["Rent, transport, wages & utilities", -(by("Rent") + by("Transport") + by("Wages") + by("Utilities")), false],
    ["Bank fees & other", -(by("Bank fees") + by("Other")), false],
    ["Net profit", inc - lines.filter((l) => l.dir === "out").reduce((s, l) => s + l.amount, 0), true],
  ];
  let y = 842 - 196;
  for (const [label, amt, isTotal] of rows) {
    txt(page, label, { x: 42, y, size: 12, font: isTotal ? bold : font, color: rgb(0.15, 0.15, 0.15) });
    const val = formatMoney(amt, p.currency, isTotal);
    txt(page, val, { x: 553 - font.widthOfTextAtSize(pdfSafe(val), 12), y, size: 12, font: isTotal ? bold : font, color: rgb(0.15, 0.15, 0.15) });
    if (isTotal) page.drawLine({ start: { x: 42, y: y - 8 }, end: { x: 553, y: y - 8 }, thickness: 1.6, color: rgb(0.09, 0.09, 0.09) });
    y -= 26;
  }
  y -= 14;
  const budgetCats: [string, number][] = [["Stock", by("Stock")], ["Packaging", by("Packaging")], ["Market fees", by("Market fees")], ["Transport", by("Transport")], ["Bank fees", by("Bank fees")]];
  txt(page, `Budget — ${monthLabel(1)}`, { x: 42, y, size: 13, font: bold, color: rgb(0.09, 0.09, 0.09) }); y -= 24;
  for (const [label, actual] of budgetCats) {
    const v = actual > 0 ? Math.round(actual * 1.1) : 150;
    txt(page, label, { x: 42, y, size: 11.5, font, color: rgb(0.15, 0.15, 0.15) });
    const val = formatMoney(v, p.currency);
    txt(page, val, { x: 553 - font.widthOfTextAtSize(val, 11.5), y, size: 11.5, font, color: rgb(0.15, 0.15, 0.15) });
    y -= 22;
  }
  txt(page, `Registration ${p.regNo} · Tax ${p.taxNo} · VAT ${p.vatNo}`, { x: 42, y: y - 18, size: 9.5, font, color: rgb(0.5, 0.5, 0.5) });
  download(await doc.save(), `${slug(p.name)}-income-statement.pdf`);
}

export async function downloadFilledForm(p: BusinessProfile) {
  const { doc, page, font, bold } = await baseDoc(p, "Vendor permit application");
  const fields: [string, string][] = [
    ["Business name", p.name], ["Trading name", p.tradingName], ["Industry", p.industry],
    ["Address", p.address], ["Owner", `${p.ownerName} (ID ${p.ownerId})`], ["Contact", p.ownerContact],
    ["Registration no.", p.regNo || "—"], ["Tax no.", p.taxNo || "—"], ["VAT no.", p.vatNo || "—"],
    ["Municipality", p.extra["Municipality"] || "— (asked in app)"], ["Health certificate no.", p.extra["Health certificate no."] || "— (asked in app)"],
  ];
  let y = 842 - 190;
  for (const [k, v] of fields) {
    txt(page, k, { x: 42, y, size: 11, font: bold, color: rgb(0.35, 0.35, 0.35) });
    txt(page, v, { x: 220, y, size: 12, font, color: rgb(0.12, 0.12, 0.12) });
    y -= 24;
  }
  // Signature block intentionally blank + highlighted
  page.drawRectangle({ x: 42, y: y - 64, width: 511, height: 62, color: rgb(0.93, 0.93, 0.93), borderColor: rgb(0.65, 0.25, 0.25), borderWidth: 1.2 });
  txt(page, "SIGNATURE", { x: 58, y: y - 24, size: 10, font: bold, color: rgb(0.6, 0.1, 0.1) });
  txt(page, "Sign here yourself — Errand never signs for you.", { x: 58, y: y - 44, size: 11, font, color: rgb(0.25, 0.25, 0.25) });
  page.drawLine({ start: { x: 340, y: y - 30 }, end: { x: 537, y: y - 30 }, thickness: 1, color: rgb(0.4, 0.4, 0.4) });
  txt(page, "Attach: certified ID copy · kitchen/food-premises photo · previous year's permit (if renewing)", { x: 42, y: y - 92, size: 10.5, font: bold, color: rgb(0.3, 0.3, 0.3) });
  download(await doc.save(), `${slug(p.name)}-vendor-permit-filled.pdf`);
}

function slug(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function fmt(n: number) { return Math.round(Math.abs(n)).toLocaleString(); }

/** Real purchase order PDF with business header/logo colour. */
export async function downloadPurchaseOrder(p: BusinessProfile, itemLabel: string, unitPrice = 18) {
  const qtyMatch = itemLabel.match(/×\s*(\d+)/);
  const qty = qtyMatch ? Number(qtyMatch[1]) : 1;
  const item = itemLabel.replace(/\s*×\s*\d+.*$/, "");
  const { doc, page, font, bold } = await baseDoc(p, "Purchase order");
  let y = 842 - 200;
  const row = (k: string, v: string, b = false) => { txt(page, k, { x: 42, y, size: 11, font: b ? bold : font, color: rgb(0.09, 0.09, 0.09) }); txt(page, v, { x: 220, y, size: 11, font, color: rgb(0.2, 0.2, 0.2) }); y -= 24; };
  row("Date", new Date().toLocaleDateString());
  row("Supplier", "MetroWholesale (your usual supplier)");
  row("", "");
  row("Item", item, true);
  row("Quantity", `${qty} units`);
  row("Unit price", formatMoney(unitPrice, p.currency));
  row("Estimated total", formatMoney(qty * unitPrice, p.currency), true);
  row("", "");
  row("Ordered by", `${p.ownerName} · ${p.name}`);
  row("Contact", p.ownerContact);
  y -= 30;
  txt(page, "This draft order was prepared by Errand. Confirm price and delivery with the supplier before paying.", { x: 42, y, size: 10, font, color: rgb(0.45, 0.45, 0.45) });
  download(await doc.save(), `errand-purchase-order.pdf`);
  return { qty, item };
}
