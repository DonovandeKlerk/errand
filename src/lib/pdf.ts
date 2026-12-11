import { PDFArray, PDFDocument, PDFName, PDFStream, StandardFonts, rgb } from "pdf-lib";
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
export function normLabelKey(s: string): string {
  return s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function labelRules(p: BusinessProfile): [RegExp, string][] {
  const parts = p.ownerName.trim().split(/\s+/).filter(Boolean);
  const surname = parts.length > 1 ? parts[parts.length - 1] : "";
  const firstNames = parts.length > 1 ? parts.slice(0, -1).join(" ") : p.ownerName;
  return [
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
}

/** Value for a form label from profile + saved answers. null = never ask (blocked/prose), "" = unknown. */
export function valueForLabel(p: BusinessProfile, label: string): string | null {
  const t = label.trim();
  if (!t) return null;
  if (/landline|\bfax\b/i.test(t)) return null;
  if (/permit must be issued|undersigned|consent letter|letter from|copy of|supporting documents/i.test(t)) return null;
  if (/^contact details\s*:?$/i.test(t)) return null;
  const key = normLabelKey(t);
  let bestPrefix = "";
  for (const [k, v] of Object.entries(p.extra || {})) {
    if (!v) continue;
    const ek = normLabelKey(k);
    if (ek === key) return v;
    const kw = ek.split(" ").length, lw = key.split(" ").length;
    if (Math.min(kw, lw) >= 2 && (key.startsWith(ek + " ") || ek.startsWith(key + " ")) && ek.length > bestPrefix.length) bestPrefix = v;
  }
  if (bestPrefix) return bestPrefix;
  for (const [re, v] of labelRules(p)) {
    if (v && re.test(t)) return v;
  }
  return "";
}

export interface FormQuestion { key: string; label: string; multiline: boolean }
const SEMANTIC_RE = /event|venue|foods?|prepared on|equipment|catered|activit|describe|supplier|stored|storage|transport|vehicle|wash|sanitation|cleaning|hygiene|staff|people|dates?\s|held|premises/i;
const LONG_ANSWER_RE = /list|describe|foods?|activit|equipment|supplier|stored|transport|wash|sanitation|cleaning/i;

/** Find every blank on the form that the profile cannot answer yet — these become popup questions. */
export async function analyzePdfForm(p: BusinessProfile, source: Uint8Array): Promise<{ questions: FormQuestion[]; mode: string }> {
  const doc = await PDFDocument.load(source, { ignoreEncryption: true });
  try {
    const fields = doc.getForm().getFields();
    if (fields.length) {
      const qs: FormQuestion[] = [];
      const seen = new Set<string>();
      for (const f of fields) {
        const raw = f.getName().replace(/[_-]+/g, " ").trim();
        if (!raw) continue;
        const v = valueForLabel(p, raw);
        if (v === null || v !== "") continue;
        const key = normLabelKey(raw);
        if (seen.has(key)) continue;
        seen.add(key);
        qs.push({ key, label: raw, multiline: raw.length > 34 || LONG_ANSWER_RE.test(raw) });
        if (qs.length >= 14) break;
      }
      return { questions: qs, mode: "fields" };
    }
  } catch { /* flat form */ }
  const pdfjs = await import("pdfjs-dist");
  const P = pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string }; Util: { transform: (a: number[], b: number[]) => number[] }; version: string };
  P.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${P.version}/build/pdf.worker.min.mjs`;
  const pdf = await pdfjs.getDocument({ data: source.slice() }).promise;
  interface Span { text: string; x0: number; x1: number; base: number; h: number }
  const questions: FormQuestion[] = [];
  const seen = new Set<string>();
  outer: for (let pn = 1; pn <= pdf.numPages; pn++) {
    const page = await pdf.getPage(pn);
    const viewport = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items as unknown as { str: string; transform: number[]; width: number; height: number }[];
    const spans: Span[] = [];
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      if (Math.abs(it.transform[1]) > 0.01 || Math.abs(it.transform[2]) > 0.01) continue;
      const t = P.Util.transform(viewport.transform, it.transform);
      spans.push({ text: it.str, x0: t[4], x1: t[4] + (it.width || 0), base: viewport.height - t[5], h: it.height || 10 });
    }
    const sorted = [...spans].sort((a, b) => b.base - a.base || a.x0 - b.x0);
    const lines: { base: number; h: number; spans: Span[] }[] = [];
    for (const s of sorted) {
      let L = lines.find((l) => Math.abs(l.base - s.base) <= Math.max(2, 0.35 * Math.max(l.h, s.h)));
      if (!L) { L = { base: s.base, h: s.h, spans: [] }; lines.push(L); }
      L.spans.push(s);
    }
    lines.forEach((l) => l.spans.sort((a, b) => a.x0 - b.x0));
    const labelLike = (t: string) => /[:?]$/.test(t.trim()) || !!valueForLabel(p, t);
    for (const line of lines) {
      const numbered = /^\d+\.$/.test((line.spans[0]?.text || "").trim());
      if (numbered) continue;
      for (const span of line.spans) {
        const t = span.text.trim();
        if (t.length < 2 || t.length > 65) continue;
        if (/^[a-z(]/.test(t)) continue;
        if (/^\d/.test(t)) continue;
        if (t === t.toUpperCase() && /[A-Z]/.test(t) && !/[:?]$/.test(t)) continue; // section heading
        if (/fill in annexure|please tick|tick the box/i.test(t)) continue;
        if (!/[:?.]$/.test(t) && !SEMANTIC_RE.test(t)) continue;
        if (!/[:?]$/.test(t)) {
          const contAbove = lines.some((l) => l !== line && span.base - l.base > 0.6 * span.h && span.base - l.base < 1.9 * span.h && l.spans.some((o) => Math.abs(o.x0 - span.x0) < 8 && !/[:?]$/.test(o.text.trim())));
          if (contAbove) continue;
        }
        const nextSpan = line.spans.filter((o) => o !== span && o.x0 >= span.x1 - 1).sort((a, b) => a.x0 - b.x0)[0] || null;
        if (nextSpan && nextSpan.x0 - span.x1 < 90 && !labelLike(nextSpan.text)) continue; // already filled
        const v = valueForLabel(p, t);
        if (v === null || v !== "") continue;
        const key = normLabelKey(t);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        questions.push({ key, label: t, multiline: t.length > 34 || LONG_ANSWER_RE.test(t) });
        if (questions.length >= 14) break outer;
      }
    }
  }
  return { questions, mode: "flat" };
}


/** Vertical table rules on a page, parsed from its content stream (re/m/l ops with the
 *  current transformation matrix). These mark where blank answer cells start. */
async function pageVLines(doc: PDFDocument, page: ReturnType<PDFDocument["addPage"]>): Promise<{ x: number; y0: number; y1: number }[]> {
  const out: { x: number; y0: number; y1: number }[] = [];
  try {
    const contents = page.node.get(PDFName.of("Contents"));
    if (!contents) return out;
    const ctx = doc.context;
    const streams: PDFStream[] = [];
    const found = ctx.lookup(contents as never);
    if (found instanceof PDFStream) streams.push(found);
    else if (found instanceof PDFArray) found.asArray().forEach((r) => { const o = ctx.lookup(r); if (o instanceof PDFStream) streams.push(o); });
    // Multiple content streams are one logical stream (PDF spec): decode all and
    // tokenise the concatenation — resetting the CTM per stream corrupts coordinates
    // when a stream boundary falls inside a q/cm block.
    const parts: string[] = [];
    for (const st of streams) {
      const raw = st.getContents();
      const filter = st.dict.get(PDFName.of("Filter"))?.toString() ?? "";
      if (filter && !filter.includes("FlateDecode")) continue;
      try {
        const ds = new DecompressionStream("deflate");
        const buf = await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(ds)).arrayBuffer();
        parts.push(new TextDecoder("latin1").decode(buf));
      } catch { continue; }
    }
    {
      const text = parts.join("\n");
      const toks = text.match(/-?\d*\.?\d+|\/\S+|[A-Za-z'"*]+/g) ?? [];
      type M = [number, number, number, number, number, number];
      const mul = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
      const pt = (m: M, x: number, y: number): [number, number] => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
      let ctm: M = [1, 0, 0, 1, 0, 0];
      const stack: M[] = [];
      let cur: [number, number] | null = null;
      let nums: number[] = [];
      for (const t of toks) {
        if (/^-?\d/.test(t)) { nums.push(parseFloat(t)); continue; }
        if (t.startsWith("/")) { nums = []; continue; }
        if (t === "q") stack.push(ctm);
        else if (t === "Q") { const p = stack.pop(); if (p) ctm = p; }
        else if (t === "cm" && nums.length >= 6) ctm = mul(nums.slice(-6) as M, ctm);
        else if (t === "m" && nums.length >= 2) cur = pt(ctm, nums[nums.length - 2], nums[nums.length - 1]);
        else if (t === "l" && nums.length >= 2 && cur) {
          const q = pt(ctm, nums[nums.length - 2], nums[nums.length - 1]);
          if (Math.abs(q[0] - cur[0]) < 0.6 && Math.abs(q[1] - cur[1]) > 8) out.push({ x: q[0], y0: Math.min(cur[1], q[1]), y1: Math.max(cur[1], q[1]) });
          cur = q;
        } else if (t === "re" && nums.length >= 4) {
          const [x, y, w, h] = nums.slice(-4);
          const [x0, y0] = pt(ctm, x, y); const [x1, y1] = pt(ctm, x + w, y + h);
          if (Math.abs(y1 - y0) > 8) { out.push({ x: x0, y0: Math.min(y0, y1), y1: Math.max(y0, y1) }); out.push({ x: x1, y0: Math.min(y0, y1), y1: Math.max(y0, y1) }); }
        }
        nums = [];
      }
    }
  } catch { /* no usable ruling info — label-relative placement still applies */ }
  return out;
}

export async function fillPdfForm(pIn: BusinessProfile, source: Uint8Array, fileName: string, answers?: Record<string, string>) {
  const p: BusinessProfile = answers && Object.keys(answers).length
    ? { ...pIn, extra: { ...(pIn.extra || {}), ...answers } }
    : pIn;
  const doc = await PDFDocument.load(source, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pen = rgb(0.08, 0.22, 0.62);
  const isLabelLike = (t: string) => /[:?]$/.test(t.trim()) || !!valueForLabel(p, t);
  const matchSpan = (text: string, nextSpanText: string | null, gapToNext: number): { v: string; key: string } | null => {
    const t = text.trim();
    if (!t || t.length > 70) return null;
    if (/^[a-z]/.test(t) && t.length > 25) return null;
    if (nextSpanText !== null && gapToNext < 90 && !isLabelLike(nextSpanText)) return null;
    const v = valueForLabel(p, t);
    if (!v) return null;
    return { v, key: `${normLabelKey(t)}|${v}` };
  };
  const wrap = (textVal: string, maxW: number, fs: number): string[] => {
    const words = textVal.split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let cur = "";
    for (const w of words) {
      let word = w;
      while (font.widthOfTextAtSize(word, fs) > maxW && word.length > 1) {
        const cut = Math.max(1, Math.floor((maxW / Math.max(1, font.widthOfTextAtSize(word, fs))) * word.length));
        if (cur) { out.push(cur); cur = ""; }
        out.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const trial = cur ? `${cur} ${word}` : word;
      if (font.widthOfTextAtSize(trial, fs) <= maxW || !cur) cur = trial;
      else { out.push(cur); cur = word; }
    }
    if (cur) out.push(cur);
    return out.length ? out : [textVal];
  };
  let filled = 0;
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
  if (!filled) {
    const pdfjs = await import("pdfjs-dist");
    const P = pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string }; Util: { transform: (a: number[], b: number[]) => number[] }; version: string ; OPS?: Record<string, number> };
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
        if (Math.abs(it.transform[1]) > 0.01 || Math.abs(it.transform[2]) > 0.01) continue;
        const t = P.Util.transform(viewport.transform, it.transform);
        spans.push({ text: it.str, x0: t[4], x1: t[4] + (it.width || 0), base: viewport.height - t[5], h: it.height || 10 });
      }
      const sorted = [...spans].sort((a, b) => b.base - a.base || a.x0 - b.x0);
      const lines: { base: number; h: number; spans: Span[] }[] = [];
      for (const s of sorted) {
        let L = lines.find((l) => Math.abs(l.base - s.base) <= Math.max(2, 0.35 * Math.max(l.h, s.h)));
        if (!L) { L = { base: s.base, h: s.h, spans: [] }; lines.push(L); }
        L.spans.push(s);
      }
      lines.forEach((l) => l.spans.sort((a, b) => a.x0 - b.x0));
      const rects = spans.map((sr) => ({ x0: sr.x0 - 2, x1: sr.x1 + 2, y0: sr.base - 0.28 * sr.h, y1: sr.base + 0.85 * sr.h }));
      const vlines = await pageVLines(doc, doc.getPage(pn - 1));
      const pdfPage = doc.getPage(pn - 1);
      if (!pdfPage) continue;
      const pageW = pdfPage.getWidth(), pageH = pdfPage.getHeight();
      const regionHits = (x: number, yTop: number, lineTexts: string[], fs: number, lh: number, exclude: Span) =>
        lineTexts.some((lt, li) => {
          const yB = yTop - li * lh;
          const w = font.widthOfTextAtSize(lt, fs);
          return rects.some((r, ri) => spans[ri] !== exclude && x < r.x1 && x + w > r.x0 && yB - 0.25 * fs < r.y1 && yB + 0.85 * fs > r.y0);
        });
      const used = new Set<string>();
      for (const line of lines) {
        for (const span of line.spans) {
          const nextSpan = line.spans.filter((o) => o !== span && o.x0 >= span.x1 - 1).sort((a, b) => a.x0 - b.x0)[0] || null;
          const m = matchSpan(span.text, nextSpan ? nextSpan.text : null, nextSpan ? nextSpan.x0 - span.x1 : 999);
          if (!m) continue;
          if (used.has(m.key)) continue;
          const safeVal = pdfSafe(m.v);
          const fs0 = Math.min(11.5, Math.max(8.5, span.h * 1.05));
          const contLine = lines.find((l) => l !== line && span.base - l.base > 0.6 * span.h && span.base - l.base < 2.4 * span.h);
          const cont = contLine ? contLine.spans.find((o) => Math.abs(o.x0 - span.x0) < 8 && (/^\(/.test(o.text.trim()) || /^[a-z]/.test(o.text.trim()))) : null;
          const slotRight = nextSpan ? nextSpan.x0 - 6 : pageW - 18;
          let done = false;
          for (const fs of [...new Set([fs0, 9.5, 8.5])]) {
            if (done) break;
            const lh = fs * 1.25;
            const cands: { x: number; y: number; w: number }[] = [];
            if (cont) {
              const cn = contLine!.spans.filter((o) => o !== cont && o.x0 >= cont.x1 - 1).sort((a, b) => a.x0 - b.x0)[0];
              cands.push({ x: cont.x1 + 8, y: cont.base, w: (cn ? cn.x0 - 6 : pageW - 18) - (cont.x1 + 8) });
            }
            const rawDivs = vlines.filter((v) => v.x > span.x1 + 4 && v.x < pageW - 24 && v.y0 < span.base + span.h && v.y1 > span.base - 2).sort((a, b) => a.x - b.x);
            const divXs: number[] = [];
            for (const d of rawDivs) if (!divXs.length || d.x - divXs[divXs.length - 1] > 4) divXs.push(d.x);
            for (let di = 0; di < divXs.length; di++) {
              const cellX = divXs[di];
              if (cellX - span.x1 > 280) break;
              const cellRight = Math.min(divXs[di + 1] ?? Infinity, slotRight, pageW - 18);
              if (cellRight - (cellX + 6) >= 110) { cands.splice(cont ? 1 : 0, 0, { x: cellX + 6, y: span.base, w: cellRight - (cellX + 6) }); break; }
            }
            cands.push({ x: span.x1 + 14, y: span.base, w: slotRight - (span.x1 + 14) });
            cands.push({ x: span.x0, y: span.base - (fs + 5), w: pageW - 18 - span.x0 });
            for (const c of cands) {
              if (c.w < 30 || c.x < 10 || c.x > pageW - 30) continue;
              const ls = wrap(safeVal, c.w, fs);
              if (ls.length > 6) continue;
              const bottom = c.y - (ls.length - 1) * lh;
              if (bottom < 24 || c.y > pageH - 10) continue;
              if (regionHits(c.x, c.y, ls, fs, lh, span)) continue;
              ls.forEach((lt, li) => pdfPage.drawText(lt, { x: c.x, y: c.y - li * lh, size: fs, font, color: pen }));
              used.add(m.key);
              filled++;
              done = true;
              break;
            }
          }
        }
      }
    }
  }
  try {
    const first = doc.getPage(0);
    first.drawText(pdfSafe("Filled by Errand from your business details - check every field, then sign yourself."), { x: 36, y: 20, size: 8.5, font, color: rgb(0.45, 0.45, 0.45) });
  } catch { /* margin stamp optional */ }
  const baseName = fileName.replace(/\.pdf$/i, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "form";
  const outName = `${baseName}-filled.pdf`;
  download(await doc.save(), outName);
  return { filled, mode: filled ? "your form, filled from profile" : "none", fileName: outName };
}
