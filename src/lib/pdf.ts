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

async function logoBytes(src: string): Promise<Uint8Array | null> {
  try {
    if (src.startsWith("data:image")) {
      const b64 = src.split(",")[1] || "";
      return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    }
    const r = await fetch(src);
    if (!r.ok) return null;
    return new Uint8Array(await r.arrayBuffer());
  } catch { return null; }
}

async function baseDoc(p: BusinessProfile, title: string) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const brand = hex(p.brand || "#171717");
  page.drawRectangle({ x: 0, y: 842 - 92, width: 595, height: 92, color: brand });
  let drewLogo = false;
  const bytes = p.logo ? await logoBytes(p.logo) : null;
  if (bytes) {
    try {
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
      const img = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      const scale = Math.min(56 / img.width, 56 / img.height);
      const w = img.width * scale, h = img.height * scale;
      page.drawRectangle({ x: 42, y: 842 - 78, width: 56, height: 56, color: rgb(1, 1, 1), opacity: 0.92 });
      page.drawImage(img, { x: 42 + (56 - w) / 2, y: 842 - 78 + (56 - h) / 2, width: w, height: h });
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

export type ReportKind = "income" | "balance" | "cashflow";
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function lineDate(d: string): Date {
  const m = String(d).match(/(\d+)\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s*(\d{4})?/);
  if (m) return new Date(Number(m[3] || new Date().getFullYear()), MON.indexOf(m[2]), Number(m[1]));
  const t = new Date(d); return isNaN(t.getTime()) ? new Date() : t;
}
const pretty = (d: Date) => `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;

/** Branded report for a chosen date range. All figures computed from ledger rows in range. */
export async function downloadReport(p: BusinessProfile, extra: LedgerLine[], kind: ReportKind, fromISO: string, toISO: string) {
  const from = new Date(fromISO + "T00:00:00"), to = new Date(toISO + "T23:59:59");
  const all = [...extra, ...SEED_LEDGER].sort((a, b) => lineDate(a.date).getTime() - lineDate(b.date).getTime());
  const inRange = all.filter((l) => { const d = lineDate(l.date); return d >= from && d <= to; });
  const before = all.filter((l) => lineDate(l.date) < from);
  const upTo = all.filter((l) => lineDate(l.date) <= to);
  const sum = (ls: LedgerLine[], dir?: string) => ls.filter((l) => !dir || l.dir === dir).reduce((s, l) => s + (l.dir === "in" ? l.amount : -l.amount), 0);
  const byCat = (ls: LedgerLine[], cat: string) => ls.filter((l) => l.category === cat && l.dir === "out").reduce((s, l) => s + l.amount, 0);
  const inc = inRange.filter((l) => l.dir === "in").reduce((s, l) => s + l.amount, 0);
  const spend = inRange.filter((l) => l.dir === "out").reduce((s, l) => s + l.amount, 0);
  const titles: Record<ReportKind, string> = { income: "Income statement", balance: "Balance sheet", cashflow: "Cash flow statement" };
  const { doc, page, font, bold } = await baseDoc(p, `${titles[kind]} — ${pretty(from)} to ${pretty(to)}`);
  let y = 842 - 196;
  const row = (label: string, amt: number, isTotal = false, note = "") => {
    txt(page, label, { x: 42, y, size: 12, font: isTotal ? bold : font, color: rgb(0.15, 0.15, 0.15) });
    const val = formatMoney(amt, p.currency, isTotal);
    txt(page, val, { x: 553 - font.widthOfTextAtSize(pdfSafe(val), 12), y, size: 12, font: isTotal ? bold : font, color: rgb(0.15, 0.15, 0.15) });
    if (note) txt(page, note, { x: 300, y, size: 10, font, color: rgb(0.5, 0.5, 0.5) });
    if (isTotal) page.drawLine({ start: { x: 42, y: y - 8 }, end: { x: 553, y: y - 8 }, thickness: 1.6, color: rgb(0.09, 0.09, 0.09) });
    y -= 26;
  };
  const heading = (t: string) => { txt(page, t, { x: 42, y, size: 13, font: bold, color: rgb(0.09, 0.09, 0.09) }); y -= 24; };
  if (kind === "income") {
    row("Sales revenue", inc);
    row("Cost of sales (stock)", -byCat(inRange, "Stock"));
    row("Market fees, transport & wages", -(byCat(inRange, "Market fees") + byCat(inRange, "Rent") + byCat(inRange, "Transport") + byCat(inRange, "Wages")));
    row("Packaging, utilities, bank fees & other", -(byCat(inRange, "Packaging") + byCat(inRange, "Utilities") + byCat(inRange, "Bank fees") + byCat(inRange, "Other")));
    row("Net profit", inc - spend, true);
  } else if (kind === "cashflow") {
    const opening = sum(before);
    heading("Cash from operations");
    row("Cash received from customers", inc);
    for (const c of ["Stock", "Packaging", "Market fees", "Transport", "Wages", "Utilities", "Bank fees", "Rent", "Other"]) {
      const v = byCat(inRange, c); if (v > 0) row(`Paid: ${c}`, -v);
    }
    row("Net cash from operations", inc - spend, true);
    y -= 10; heading("Cash reconciliation");
    row("Opening cash (before selected period)", opening);
    row("Closing cash", opening + inc - spend, true);
  } else {
    const cash = sum(upTo);
    const opening = sum(before);
    const periodProfit = inc - spend;
    heading("Assets");
    row("Cash in bank (net to period end)", cash, true);
    y -= 6; heading("Liabilities");
    row("Loans & amounts owed", 0, false, "none recorded in ledger");
    y -= 6; heading("Equity");
    row("Retained profit brought forward", opening);
    row("Profit for selected period", periodProfit);
    row(`Total equity & liabilities`, cash, true);
    txt(page, "Assets equal equity & liabilities — balance sheet balances from your ledger.", { x: 42, y: y - 4, size: 10, font, color: rgb(0.45, 0.45, 0.45) }); y -= 22;
  }
  y -= 16;
  heading(`Ledger lines in selected period (${inRange.length})`);
  for (const l of inRange) {
    if (y < 90) break;
    txt(page, `${l.date}  ${pdfSafe(l.desc)} (${l.category})`, { x: 42, y, size: 10.5, font, color: rgb(0.25, 0.25, 0.25) });
    const val = formatMoney(l.dir === "in" ? l.amount : -l.amount, p.currency);
    txt(page, val, { x: 553 - font.widthOfTextAtSize(pdfSafe(val), 10.5), y, size: 10.5, font, color: rgb(0.25, 0.25, 0.25) });
    y -= 20;
  }
  txt(page, `Registration ${p.regNo} · Tax ${p.taxNo} · VAT ${p.vatNo}`, { x: 42, y: y - 16, size: 9.5, font, color: rgb(0.5, 0.5, 0.5) });
  const names: Record<ReportKind, string> = { income: "income-statement", balance: "balance-sheet", cashflow: "cashflow" };
  download(await doc.save(), `${slug(p.name)}-${names[kind]}-${fromISO}-to-${toISO}.pdf`);
  return { kind, lines: inRange.length };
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

/** Fill a user-supplied PDF form from the profile. Tries real AcroForm fields first;
 *  for flat print-to-PDF forms, finds label text (via pdf.js) and writes the matching
 *  profile value beside/below each label, in blue pen so the user can check it.
 *  The original document is kept; signature areas are never touched. */
export async function fillPdfForm(p: BusinessProfile, source: Uint8Array, fileName: string) {
  const doc = await PDFDocument.load(source, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pen = rgb(0.08, 0.22, 0.62);
  const parts = p.ownerName.trim().split(/\s+/).filter(Boolean);
  const surname = parts.length > 1 ? parts[parts.length - 1] : "";
  const firstNames = parts.length > 1 ? parts.slice(0, -1).join(" ") : p.ownerName;
  const rules: [RegExp, string][] = [
    [/identity\s*(number|no\.?)/i, p.ownerId || ""],
    [/surname/i, surname],
    [/name of business|business name/i, p.name],
    [/trading name/i, p.tradingName || ""],
    [/certificate of acceptability no/i, p.extra["Health certificate no."] || ""],
    [/business licen[cs]e no/i, p.regNo || ""],
    [/valid business licen[cs]e/i, p.regNo ? "Yes" : ""],
    [/residential address/i, p.address],
    [/postal address|mailing address/i, p.address],
    [/name of (the )?(event )?organiser|event organiser/i, p.ownerName],
    [/(contact details.*)?\bcell\b/i, p.ownerContact || ""],
    [/^landline|^telephone|^tel\b/i, ""],
    [/e-?mail/i, p.extra["Email"] || ""],
    [/registration (no|number)|company reg/i, p.regNo || ""],
    [/tax (no|number)/i, p.taxNo || ""],
    [/vat (no|number)/i, p.vatNo || ""],
    [/^name\s*:?$/i, firstNames],
    [/full name/i, p.ownerName],
  ];
  const matchValue = (text: string): string => {
    if (!text || text.length > 70 || /permit must be issued|undersigned|consent letter|letter from|copy of/i.test(text)) return "";
    for (const [re, v] of rules) if (v && re.test(text)) return v;
    return "";
  };
  let filled = 0;
  // 1) Real form fields
  try {
    const form = doc.getForm();
    for (const field of form.getFields()) {
      const v = matchValue(field.getName().replace(/[_-]+/g, " "));
      if (!v) continue;
      try {
        const t = field.constructor.name === "PDFTextField" ? field as unknown as { setText: (s: string) => void } : null;
        if (t && typeof t.setText === "function") { t.setText(pdfSafe(v)); filled++; }
      } catch { /* try next */ }
    }
    if (filled) form.updateFieldAppearances(font);
  } catch { /* no AcroForm — overlay route below */ }
  // 2) Flat form overlay: locate labels, write values next to them
  if (!filled) {
    const pdfjs = await import("pdfjs-dist");
    (pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc =
      `https://cdn.jsdelivr.net/npm/pdfjs-dist@${(pdfjs as unknown as { version: string }).version}/build/pdf.worker.min.mjs`;
    const pdf = await pdfjs.getDocument({ data: source.slice() }).promise;
    for (let pn = 1; pn <= pdf.numPages; pn++) {
      const page = await pdf.getPage(pn);
      const viewport = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = (tc.items as unknown as { str: string; transform: number[]; width: number }[])
        .filter((it) => it.str && it.str.trim())
        .map((it) => ({ text: it.str, x: it.transform[4], yTop: it.transform[5], w: it.width || 0 }));
      const used = new Set<string>();
      const pdfPage = doc.getPage(pn - 1);
      if (!pdfPage) continue;
      const pageW = pdfPage.getWidth(), pageH = pdfPage.getHeight();
      for (const it of items) {
        const val = matchValue(it.text);
        if (!val) continue;
        const key = it.text.trim().toLowerCase() + "|" + val;
        if (used.has(key)) continue;
        used.add(key);
        const fs = 10.5;
        const safeVal = pdfSafe(val);
        const vw = font.widthOfTextAtSize(safeVal, fs);
        const baseline = it.yTop; // pdf.js item transform[5] is PDF bottom-origin baseline
        const hitsText = (x: number, yBase: number) => items.some((o) => o !== it && x < o.x + o.w + 4 && x + vw > o.x - 4 && yBase > o.yTop - fs - 3 && yBase - fs < o.yTop + 3);
        let vx = it.x + it.w + 14, vy = baseline;
        if (vx + vw > pageW - 24 || hitsText(vx, vy)) {
          const bx = it.x, by = baseline - (fs + 5);
          if (by < 26 || hitsText(bx, by)) continue; // no clean space — leave blank rather than scribble over the form
          vx = bx; vy = by;
        }
        if (vy < 26) continue;
        pdfPage.drawText(safeVal, { x: vx, y: vy, size: fs, font, color: pen });
        filled++;
      }
      void viewport; void pageH;
    }
  }
  // Honest stamp on page 1 margin
  try {
    const first = doc.getPage(0);
    first.drawText(pdfSafe("Filled by Errand from your profile - check every field, then sign yourself."), { x: 36, y: 20, size: 8.5, font, color: rgb(0.45, 0.45, 0.45) });
  } catch { /* margin stamp optional */ }
  const base = fileName.replace(/\.pdf$/i, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "form";
  const outName = `${base}-filled.pdf`;
  download(await doc.save(), outName);
  return { filled, mode: filled && source.length ? "your form, filled from profile" : "none", fileName: outName };
}
