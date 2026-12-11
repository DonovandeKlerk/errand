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
    [/^\s*(id|i\.d\.)\s*(number|no\.?)/i, p.ownerId || ""],
    [/surname/i, surname],
    [/first\s*names?/i, firstNames],
    [/valid business licen[cs]e/i, p.regNo ? "Yes" : ""],
    [/business licen[cs]e\s*(no|number)/i, p.regNo || ""],
    [/certificate of acceptability\s*(no|number)/i, p.extra["Health certificate no."] || ""],
    [/trading name/i, p.tradingName || p.name],
    [/name of business|business name|company name|name of (the )?business/i, p.name],
    [/registration\s*(no|number)|company reg/i, p.regNo || ""],
    [/tax\s*(no|number|reference)/i, p.taxNo || ""],
    [/vat\s*(no|number)/i, p.vatNo || ""],
    [/residential address/i, p.address],
    [/postal address|mailing address/i, p.address],
    [/business address/i, p.address],
    [/^address\s*:?$/i, p.address],
    [/name of (the )?(event )?organiser|event organiser name|organiser'?s? name/i, p.ownerName],
    [/name of applicant|applicant'?s? name|owner'?s? name|name of owner|proprietor/i, p.ownerName],
    [/\bcell\b|mobile/i, p.ownerContact || ""],
    [/phone|telephone|contact (number|no)/i, p.ownerContact || ""],
    [/e-?mail/i, p.extra["Email"] || ""],
    [/full name/i, p.ownerName],
    [/^name\s*:?$/i, firstNames],
  ];
  const labelLike = (t: string) => {
    const s = t.trim();
    return /[:?]$/.test(s) || rules.some(([re, v]) => v && re.test(s));
  };
  // A span is a fillable label only if it is not prose, not a blocked field
  // (landline/fax), and not already filled (no value-like neighbour to its right).
  const matchSpan = (text: string, nextSpanText: string | null, gapToNext: number): { v: string; ri: number } | null => {
    const t = text.trim();
    if (!t || t.length > 70) return null;
    if (/^[a-z]/.test(t) && t.length > 25) return null; // sentence continuation, not a label
    if (/permit must be issued|undersigned|consent letter|letter from|copy of|supporting documents/i.test(t)) return null;
    if (/landline|\bfax\b/i.test(t)) return null;
    if (nextSpanText !== null && gapToNext < 90 && !labelLike(nextSpanText)) return null;
    for (let i = 0; i < rules.length; i++) {
      const [re, v] = rules[i];
      if (v && re.test(t)) return { v, ri: i };
    }
    return null;
  };
  let filled = 0;
  // 1) Real AcroForm fields
  try {
    const form = doc.getForm();
    for (const field of form.getFields()) {
      const m = matchSpan(field.getName().replace(/[_-]+/g, " "), null, 999);
      if (!m) continue;
      try {
        const t = field.constructor.name === "PDFTextField" ? (field as unknown as { setText: (s: string) => void }) : null;
        if (t && typeof t.setText === "function") { t.setText(pdfSafe(m.v)); filled++; }
      } catch { /* try next */ }
    }
    if (filled) form.updateFieldAppearances(font);
  } catch { /* no AcroForm — overlay route below */ }
  // 2) Flat form overlay: group spans into lines, match labels, write values
  //    only into blank space (right of label, right of its continuation line,
  //    or below it) — never over printed text.
  if (!filled) {
    const pdfjs = await import("pdfjs-dist");
    const P = pdfjs as unknown as {
      GlobalWorkerOptions: { workerSrc: string };
      Util: { transform: (a: number[], b: number[]) => number[] };
      version: string;
    };
    P.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${P.version}/build/pdf.worker.min.mjs`;
    const pdf = await pdfjs.getDocument({ data: source.slice() }).promise;
    interface Span { text: string; x0: number; x1: number; base: number; h: number }
    for (let pn = 1; pn <= pdf.numPages; pn++) {
      const page = await pdf.getPage(pn);
      const viewport = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = tc.items as unknown as { str: string; transform: number[]; width: number; height: number }[];
      const spans: Span[] = [];
      for (const it of items) {
        if (!it.str || !it.str.trim()) continue;
        if (Math.abs(it.transform[1]) > 0.01 || Math.abs(it.transform[2]) > 0.01) continue; // rotated text
        const t = P.Util.transform(viewport.transform, it.transform); // viewport coords, origin top-left
        const x0 = t[4];
        spans.push({ text: it.str, x0, x1: x0 + (it.width || 0), base: viewport.height - t[5], h: it.height || 10 });
      }
      const sorted = [...spans].sort((a, b) => b.base - a.base || a.x0 - b.x0);
      const lines: { base: number; h: number; spans: Span[] }[] = [];
      for (const s of sorted) {
        let L = lines.find((l) => Math.abs(l.base - s.base) <= Math.max(2, 0.35 * Math.max(l.h, s.h)));
        if (!L) { L = { base: s.base, h: s.h, spans: [] }; lines.push(L); }
        L.spans.push(s);
      }
      lines.forEach((l) => l.spans.sort((a, b) => a.x0 - b.x0));
      const rects = spans.map((s) => ({ x0: s.x0 - 2, x1: s.x1 + 2, y0: s.base - 0.28 * s.h, y1: s.base + 0.85 * s.h }));
      const pdfPage = doc.getPage(pn - 1);
      if (!pdfPage) continue;
      const pageW = pdfPage.getWidth(), pageH = pdfPage.getHeight();
      const hitsText = (x: number, yBase: number, vw: number, fs: number, exclude: Span) =>
        rects.some((r, i) => spans[i] !== exclude && x < r.x1 && x + vw > r.x0 && yBase - 0.25 * fs < r.y1 && yBase + 0.85 * fs > r.y0);
      const used = new Set<string>();
      for (const line of lines) {
        for (const span of line.spans) {
          const nextSpan = line.spans.filter((o) => o !== span && o.x0 >= span.x1 - 1).sort((a, b) => a.x0 - b.x0)[0] || null;
          const m = matchSpan(span.text, nextSpan ? nextSpan.text : null, nextSpan ? nextSpan.x0 - span.x1 : 999);
          if (!m) continue;
          const key = `${m.ri}|${m.v}`;
          if (used.has(key)) continue;
          const safeVal = pdfSafe(m.v);
          let fs = Math.min(11.5, Math.max(8.5, span.h * 1.05));
          let vw = font.widthOfTextAtSize(safeVal, fs);
          const slotRight = nextSpan ? nextSpan.x0 - 6 : pageW - 18;
          while (vw > slotRight - (span.x1 + 8) && fs > 7.5) { fs -= 0.5; vw = font.widthOfTextAtSize(safeVal, fs); }
          const contLine = lines.find((l) => l !== line && span.base - l.base > 0.6 * span.h && span.base - l.base < 2.4 * span.h);
          const cont = contLine ? contLine.spans.find((o) => Math.abs(o.x0 - span.x0) < 8 && (/^\(/.test(o.text.trim()) || /^[a-z]/.test(o.text.trim()))) : null;
          const candidates: { x: number; y: number }[] = [];
          if (cont) candidates.push({ x: cont.x1 + 8, y: cont.base });
          candidates.push({ x: span.x1 + 8, y: span.base });
          candidates.push({ x: span.x0, y: span.base - (fs + 5) });
          for (const c of candidates) {
            if (c.x + vw > pageW - 18 || c.y < 20 || c.y > pageH - 10) continue;
            if (hitsText(c.x, c.y, vw, fs, span)) continue;
            pdfPage.drawText(safeVal, { x: c.x, y: c.y, size: fs, font, color: pen });
            used.add(key);
            filled++;
            break;
          }
        }
      }
    }
  }
  // Honest stamp on page 1 margin
  try {
    const first = doc.getPage(0);
    first.drawText(pdfSafe("Filled by Errand from your profile - check every field, then sign yourself."), { x: 36, y: 20, size: 8.5, font, color: rgb(0.45, 0.45, 0.45) });
  } catch { /* margin stamp optional */ }
  const baseName = fileName.replace(/\.pdf$/i, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "form";
  const outName = `${baseName}-filled.pdf`;
  download(await doc.save(), outName);
  return { filled, mode: filled && source.length ? "your form, filled from profile" : "none", fileName: outName };
}
