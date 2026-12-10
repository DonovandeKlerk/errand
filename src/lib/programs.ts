import type { ImportedData } from "./importers";

export interface BusinessProfile {
  name: string; tradingName: string; industry: string; description: string;
  address: string; ownerName: string; ownerId: string; ownerContact: string;
  regNo: string; taxNo: string; vatNo: string; bank: string; yearEnd: string;
  currency: string; brand: string; extra: Record<string, string>; logo?: string; brandColors?: string[];
}

export const DEMO_PROFILE: BusinessProfile = {
  name: "Golden Crust Bakes", tradingName: "Golden Crust", industry: "Home bakery — weekend market food stall",
  description: "Sourdough, pastries and cakes baked at home, sold at Saturday markets.",
  address: "14 Acacia Ave, Kalk Bay", ownerName: "A. Naidoo", ownerId: "9001015800081",
  ownerContact: "082 555 0147", regNo: "2024/118842/07", taxNo: "9123 456 7890", vatNo: "4123456789",
  bank: "FNB ···· 4821", yearEnd: "28 Feb 2027", currency: "R", brand: "#171717", extra: {},
};

export interface LedgerLine { date: string; desc: string; category: string; amount: number; dir: "in" | "out"; conf: number }

export const SEED_LEDGER: LedgerLine[] = [
  { date: "2 Nov", desc: "Saturday market sales", category: "Sales", amount: 640, dir: "in", conf: 98 },
  { date: "3 Nov", desc: "Flour & eggs — MetroWholesale", category: "Stock", amount: 212, dir: "out", conf: 94 },
  { date: "4 Nov", desc: "Corner Store cash slip", category: "Stock", amount: 86, dir: "out", conf: 61 },
  { date: "5 Nov", desc: "Petrol — market run", category: "Transport", amount: 150, dir: "out", conf: 92 },
  { date: "8 Nov", desc: "Saturday market sales", category: "Sales", amount: 725, dir: "in", conf: 98 },
  { date: "9 Nov", desc: "Stall fees — Kalk Bay market", category: "Rent", amount: 300, dir: "out", conf: 96 },
  { date: "12 Nov", desc: "Wages — Saturday helper", category: "Wages", amount: 400, dir: "out", conf: 97 },
  { date: "15 Nov", desc: "Online order — birthday cake", category: "Sales", amount: 480, dir: "in", conf: 95 },
  { date: "17 Nov", desc: "Electricity top-up", category: "Utilities", amount: 120, dir: "out", conf: 89 },
  { date: "19 Nov", desc: "Bank fees", category: "Bank fees", amount: 45, dir: "out", conf: 99 },
];

const q = (s: string) => `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

export type AgentId = "overview" | "profile" | "books" | "financials" | "ads" | "compliance" | "registration" | "stock" | "calendar";

export function classify(prompt: string): AgentId {
  const p = prompt.toLowerCase();
  if (/(logo|profile|brand|business details|setup|onboard)/.test(p)) return "profile";
  if (/(financ|budget|income statement|profit|balance sheet|cash flow|trend|vat return)/.test(p)) return "financials";
  if (/(ledger|book|categor|bank|statement|receipt|slip|expense|spent|sales log)/.test(p)) return "books";
  if (/(ad|advert|promo|marketing|instagram|poster|product photo)/.test(p)) return "ads";
  if (/(permit|complian|certificate|form|licen|registration form|apply|application)/.test(p)) return "compliance";
  if (/(register (the|my|a)|company registration|cipc|register.*business)/.test(p)) return "registration";
  if (/(stock|inventory|reorder|low stock|ingredients|flour)/.test(p)) return "stock";
  if (/what needs me|overview|dashboard|good morning/.test(p)) return "overview";
  if (/(calendar|market day|schedule|deadline|meeting|this week)/.test(p)) return "calendar";
  return "overview";
}

const money = (n: number, cur = "R") => `${cur}${Math.round(Math.abs(n)).toLocaleString()}`;
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export function monthLabel(offset = 0): string { const d = new Date(); d.setMonth(d.getMonth() + offset); return MONTHS[d.getMonth()] || ""; }
export function todayLabel(): string { const d = new Date(); return `${d.getDate()} ${MONTHS[d.getMonth()] || ""} ${d.getFullYear()}`; }

export interface ProgramOpts { reviews?: string[]; permits?: Record<string, string>; regSteps?: { title: string; detail: string }[]; adBatch?: number; productName?: string; neuronsLeft?: number | null }
export function programFor(prompt: string, profile: BusinessProfile, extra: LedgerLine[] = [], data?: ImportedData, opts: ProgramOpts = {}): string {
  const { reviews = [], permits = {}, regSteps, adBatch = 0, productName, neuronsLeft } = opts;
  const agent = classify(prompt);
  switch (agent) {
    case "profile": return profileProgram(profile);
    case "books": return booksProgram(profile, extra, data, reviews);
    case "financials": return financialsProgram(profile, extra, data);
    case "ads": return adsProgram(profile, adBatch, productName, neuronsLeft);
    case "compliance": return complianceProgram(profile, permits);
    case "registration": return registrationProgram(profile, regSteps);
    case "stock": return stockProgram(profile, extra);
    case "calendar": return calendarProgram(profile, data);
    default: return overviewProgram(profile, extra, data);
  }
}

function totals(lines: LedgerLine[]) {
  const inc = lines.filter((l) => l.dir === "in").reduce((s, l) => s + l.amount, 0);
  const out = lines.filter((l) => l.dir === "out").reduce((s, l) => s + l.amount, 0);
  return { inc, out, net: inc - out };
}

function overviewProgram(p: BusinessProfile, extra: LedgerLine[], data?: ImportedData): string {
  const t = totals([...SEED_LEDGER, ...extra]);
  return [
    `root = Stack(${q("Good morning, " + p.name)}, "Today is ${todayLabel()}. One business profile feeds every agent. Pick a job — or ask for anything above.", [hero, agents, inbox, verdict])`,
    `hero = Grid([s1, s2, s3])`,
    `s1 = Stat("${monthLabel()} net", "${t.net >= 0 ? "+" : "-"}${money(t.net, p.currency)}", "Sales ${money(t.inc, p.currency)} · costs ${money(t.out, p.currency)}")`,
    `s2 = Stat("Needs review", "2 lines", "Low-confidence bank lines waiting for one tap")`,
    `s3 = Stat("Low stock", "3 items", "Flour, eggs and butter — reorder before Saturday")`,
    `agents = Section("Your agents", [a1, a2, a3, a4, a5])`,
    `a1 = ActionButton("Open the books", "goto-books", true)`,
    `a2 = ActionButton("Financials & budget", "goto-financials", false)`,
    `a3 = ActionButton("Make an ad", "goto-ads", false)`,
    `a4 = ActionButton("Permits & forms", "goto-compliance", false)`,
    `a5 = ActionButton("Stock & calendar", "goto-stock", false)`,
    data && data.emails.length ? `inbox = Section("Important email", [${data.emails.map((_, i) => `e${i}`).join(", ")}])` : `inbox = Note("Import an .eml inbox in Books to file important mail here.")`,
    data ? data.emails.map((e, i) => `e${i} = ReviewCard(${q(e.from)}, ${q(e.subject)}, "Inbox", "Add to books")`).join("\n") : "",
    `verdict = Note("Verdict: profit is up, stock is low, and bank lines need review. Everything else is handled.")`,
  ].join("\n");
}

function profileProgram(p: BusinessProfile): string {
  return [
    `root = Stack("Business profile", "Typed once. Every agent — books, ads, permits, forms — reads from here.", [logo, card, verdict])`,
    `logo = Section("Your logo — pick a brand", [pick])`,
    `pick = LogoPicker(${q(p.name)}, ${q(p.industry)})`,
    `card = ProfileCard(${q(p.name)}, ${q(p.industry)}, ${q(p.regNo || "Not set yet")}, ${q(p.taxNo || "Not set yet")}, ${q(p.vatNo || "Not set yet")}, ${q(p.currency)}, ${q(p.address)})`,
    `verdict = Note("Verdict: logo picked = brand colour set. Statements and ads now carry your name, colours and details automatically.")`,
  ].join("\n");
}

function booksProgram(p: BusinessProfile, extra: LedgerLine[], data?: ImportedData, accepted: string[] = []): string {
  const lines = [...extra, ...SEED_LEDGER];
  const t = totals(lines);
  const rows = lines.slice(0, 7).map((l, i) => `l${i} = LedgerRow(${q(l.date)}, ${q(l.desc)}, ${q(l.category)}, ${q(money(l.amount, p.currency))}, ${q(l.dir)}, ${l.conf})`);
  const importedNote = data && data.txns.length ? `${data.txns.length} lines from your imported statement are filed below.` : "Seeded ${monthLabel()} lines — import a statement or snap a slip to add yours.";
  return [
    `root = Stack("Books — this month", "${importedNote} Low-confidence lines get one-tap review.", [hero, review, upload, rows, actions, verdict])`,
    `hero = Grid([s1, s2])`,
    `s1 = Stat("Money in", "${money(t.inc, p.currency)}", "from ${lines.filter((l) => l.dir === "in").length} lines")`,
    `s2 = Stat("Money out", "${money(t.out, p.currency)}", "net ${t.net >= 0 ? "+" : "-"}${money(t.net, p.currency)}")`,
    `${accepted.length >= 2 ? `review = Note("All review lines accepted — saved.")` : `review = Section("Needs your eyes", [${accepted.includes("Corner Store cash slip") ? "" : "r1, "}${accepted.includes("Neighbour payment") ? "" : "r2"}])`}`,
    `r1 = ReviewCard("Corner Store cash slip — ${money(86, p.currency)}", "Photo of a till slip. Category read at 61% — eggs or cleaning supplies?", "Stock", "Accept")`,
    `r2 = ReviewCard("Neighbour payment — ${money(150, p.currency)}", "Bank line with no reference. Wages, or a loan repaid?", "Wages", "Accept")`,
    `upload = Section("Add proof", [up])`,
    `up = DocumentUpload("Drop a cash slip photo or bank statement", "PDF, CSV or photo — we read every line")`,
    `rows = Section("Ledger", [${lines.slice(0, 7).map((_, i) => `l${i}`).join(", ")}])`,
    ...rows,
    `actions = ActionButton("Export CSV for Xero / Sage / QuickBooks", "export-csv", true)`,
    `verdict = Note("Verdict: accept the 2 review lines and ${monthLabel()} files itself. Nothing to type twice — sales here also cut your stock.")`,
  ].join("\n");
}

function financialsProgram(p: BusinessProfile, extra: LedgerLine[], data?: ImportedData): string {
  const lines = [...extra, ...SEED_LEDGER]; const t = totals(lines);
  const by = (cat: string) => lines.filter((l) => l.category === cat && l.dir === "out").reduce((s, l) => s + l.amount, 0);
  return [
    `root = Stack("Financials & budget", "Built live from your ledger — ${lines.length} lines. Export carries your logo and brand colour.", [hero, stmt, trend, budget, actions, verdict])`,
    `hero = Grid([s1, s2, s3])`,
    `s1 = Stat("Revenue", "${money(t.inc, p.currency)}", "this month")`,
    `s2 = Stat("Gross profit", "${money(Math.max(0, t.inc - by("Stock")), p.currency)}", "after stock costs")`,
    `s3 = Stat("Net", "${t.net >= 0 ? "+" : "-"}${money(t.net, p.currency)}", "cash flow summary below")`,
    `stmt = Section("Income statement — ${monthLabel()}", [i1, i2, i3, i4, i5])`,
    `i1 = StatementLine("Sales revenue", "${money(t.inc, p.currency)}", false)`,
    `i2 = StatementLine("Cost of sales (stock)", "-${money(by("Stock"), p.currency)}", false)`,
    `i3 = StatementLine("Rent, transport, wages & utilities", "-${money(by("Rent") + by("Transport") + by("Wages") + by("Utilities"), p.currency)}", false)`,
    `i4 = StatementLine("Bank fees & other", "-${money(by("Bank fees") + by("Other"), p.currency)}", false)`,
    `i5 = StatementLine("Net profit", "${money(t.net, p.currency)}", true)`,
    `trend = Grid([t1, t2, t3, t4, t5])`,
    `t1 = TrendBar("Jul", 55, "${money(t.inc * .62, p.currency)}")`,
    `t2 = TrendBar("Aug", 68, "${money(t.inc * .74, p.currency)}")`,
    `t3 = TrendBar("Sep", 61, "${money(t.inc * .7, p.currency)}")`,
    `t4 = TrendBar("Oct", 84, "${money(t.inc * .91, p.currency)}")`,
    `t5 = TrendBar("Nov", 100, "${money(t.inc, p.currency)}")`,
    `budget = Section("Budget — ${monthLabel(1)} (drag to edit)", [b1, b2, b3, b4])`,
    `b1 = BudgetSlider("Stock", ${Math.round(by("Stock") * 1.1)}, ${Math.round(by("Stock") * 2.2) || 600}, "${money(by("Stock"), p.currency)}")`,
    `b2 = BudgetSlider("Stall rent & fees", ${by("Rent")}, ${Math.max(600, by("Rent") * 2)}, "${money(by("Rent"), p.currency)}")`,
    `b3 = BudgetSlider("Transport", ${by("Transport")}, ${Math.max(400, by("Transport") * 2)}, "${money(by("Transport"), p.currency)}")`,
    `b4 = BudgetSlider("Wages", ${by("Wages")}, ${Math.max(800, by("Wages") * 2)}, "${money(by("Wages"), p.currency)}")`,
    `actions = ActionButton("Download branded income statement (PDF)", "download-statement", true)`,
    `verdict = Note("Verdict: ${monthLabel()} made ${money(t.net, p.currency)}. The ${monthLabel(1)} budget is set from real spending — tweak any slider and export.")`,
  ].join("\n");
}

function adsProgram(p: BusinessProfile, batch = 0, productName?: string, neuronsLeft?: number | null): string {
  const heads = [["Fresh at the Saturday market","Still warm. Still here.","New batch Saturdays","Market day · Kalk Bay"],["Baked Friday. Gone by Saturday.","Weekend cakes — pre-order now","20 loaves only","Stall 4 · follow the smell"]];
  const H = heads[batch % heads.length];
  const neuronLine = neuronsLeft == null ? "Image credits (Cloudflare) not configured — SVG ads still download." : `${neuronsLeft} ad images left today (Cloudflare free tier resets 00:00 UTC).`;
  return [
    `root = Stack("Ad agent", "Your product photo + logo + brand = four ready variations. Edit the words, copy, post.", [hero, nline, upload, genrow, gallery, verdict])`,
    `hero = Stat("Saturday market", "2 days away", "Post today and the stall sells out by 11am — last week did")`,
    `nline = Note(${q(neuronLine)})`,
    `upload = Section("Your product", [up])`,
    `up = DocumentUpload("Drop a product photo", "A croissant on a board is perfect — we use it as the hero")`,
    `genrow = ActionButton("Generate 4 ads with AI", "generate-ads", true)`,
    `gallery = Grid([ad1, ad2, ad3, ad4])`,
    `ad1 = AdCard(${q(H[0])}, "Sourdough croissants, baked Friday night. Find ${p.name} at stall 4.", "square", ${q(productName || "croissant")}, 0)`,
    `ad2 = AdCard(${q(H[1])}, "Mini cakes for the weekend — pre-order by Friday noon.", "story", "cake", 1)`,
    `ad3 = AdCard(${q(H[2])}, "Wednesdays were never this good. Limited batch of 20.", "square", "sandwich", 2)`,
    `ad4 = AdCard(${q(H[3])}, "This Saturday from 8am. Follow the smell of butter.", "banner", "croissant", 3)`,
    `verdict = Note("Verdict: pick one, copy the caption, post it. The logo and colours are already ${p.name}'s.")`,
  ].join("\n");
}

function complianceProgram(p: BusinessProfile, permits: Record<string, string> = {}): string {
  const missing = !p.extra["Municipality"];
  return [
    `root = Stack("Permits & forms", "Likely paperwork for a market food stall — tracked in one checklist, filled from your profile.", [checks, form, preview, actions, verdict])`,
    `checks = Section("Likely needs for a market food stall", [c1, c2, c3, c4])`,
    `c1 = ComplianceItem("Vendor / stall permit", "Local municipality", ${q(permits["Vendor / stall permit"] || "in progress")}, "Kalk Bay market office")`,
    `c2 = ComplianceItem("Certificate of Acceptability (food)", "Municipal health dept", ${q(permits["Certificate of Acceptability (food)"] || "not started")}, "your kitchen is inspected")`,
    `c3 = ComplianceItem("Business registration (CIPC)", "Companies registry", "done", p.regNo || "see profile")`,
    `c4 = ComplianceItem("VAT registration check", "SARS", ${q(permits["VAT registration check"] || "not started")}, "turnover vs threshold")`,
    ...(missing ? [`form = MissingInfoForm("The permit form needs 3 things your profile doesn't have", "Municipality", "Health certificate no.", "Permit expiry date")`] : []),
    `preview = Section("Vendor permit application — filled from your profile", [f1, f2, f3, f4, f5, f6])`,
    `f1 = FieldRow("Business name", ${q(p.name)}, false)`,
    `f2 = FieldRow("Trading name", ${q(p.tradingName)}, false)`,
    `f3 = FieldRow("Registration no.", ${q(p.regNo || "")}, ${p.regNo ? "false" : "true"})`,
    `f4 = FieldRow("Tax no.", ${q(p.taxNo || "")}, ${p.taxNo ? "false" : "true"})`,
    `f5 = FieldRow("Municipality", ${q(p.extra["Municipality"] || "")}, ${missing ? "true" : "false"})`,
    `f6 = FieldRow("Signature", "Sign here yourself", true)`,
    `actions = Grid([da, du])`,
    `da = ActionButton("Download filled PDF", "download-form", true)`,
    `du = DocumentUpload("Drop any other PDF form", "We map its fields to your profile and fill it")`,
    `verdict = Note("Verdict: everything except the signature is done. Attach: ID copy + kitchen photo. You sign, you submit.")`,
  ].join("\n");
}

function registrationProgram(p: BusinessProfile, customSteps?: { title: string; detail: string }[]): string {
  return [
    `root = Stack("Registration — guided co-pilot", "Paste any registry link and every step is prepared from your profile. You submit and pay on the official site — never here.", [steps, verdict])`,
    `${customSteps && customSteps.length ? `steps = Section("Steps from your link", [${customSteps.map((_, i) => `cs${i}`).join(", ")}])` : `steps = Section("Steps, pre-filled", [s1, s2, s3, s4, s5])`}`,
    customSteps ? customSteps.map((s, i) => `cs${i} = StepItem(${i + 1}, ${q(s.title)}, ${q(s.detail)}, ${i === 0 ? '"active"' : '"todo"'})`).join("\n") : "",
    `s1 = StepItem(1, "Name reservation", ${q(`"${p.name}" — checked against the register, 3 alternatives ready.` )}, "done")`,
    `s2 = StepItem(2, "Company details", ${q(`${p.regNo || "New company"} · ${p.address} · financial year-end ${p.yearEnd}.` )}, "active")`,
    `s3 = StepItem(3, "Directors & ID", ${q(`${p.ownerName} · ID on file · certified copy attached.` )}, "todo")`,
    `s4 = StepItem(4, "Tax & VAT numbers", ${q(`${p.taxNo || "To be issued"} · ${p.vatNo || "VAT: below threshold, optional"} · ${p.bank}.` )}, "todo")`,
    `s5 = StepItem(5, "Submit & pay on the official site", "Every answer is copied into a checklist. Payment happens there, signature is yours.", "todo")`,
    `verdict = Note("Verdict: co-pilot mode — Errand prepares everything, you press the final buttons on the official registry.")`,
  ].join("\n");
}

export const DEMO_STOCK = [
  { name: "Bread flour 25kg", qty: 3, par: 8, unit: 18 },
  { name: "Butter 500g blocks", qty: 4, par: 10, unit: 7 },
  { name: "Sugar 25kg", qty: 6, par: 10, unit: 14 },
  { name: "Free-range eggs (trays)", qty: 2, par: 6, unit: 9 },
  { name: "Cake boxes (flat)", qty: 40, par: 100, unit: 1 },
];

function stockProgram(p: BusinessProfile, extra: LedgerLine[] = []): string {
  const sales = extra.filter((l) => l.dir === "in").length;
  const purchases = extra.filter((l) => l.dir === "out" && l.category === "Stock");
  const dynamic = purchases.slice(0, 3).map((l, i) => ({ name: l.desc, qty: 1, par: 5, unit: l.amount, dyn: i }));
  const items = [...DEMO_STOCK.map((s, i) => ({ ...s, dyn: -1, idx: i })), ...dynamic.map((d) => ({ ...d, idx: DEMO_STOCK.length + d.dyn }))];
  const alerts = items.map((s, n) => {
    const qty = s.dyn === -1 && s.name.startsWith("Bread flour") ? Math.max(0, s.qty - sales) : s.qty;
    return `a${n} = StockAlert(${q(s.name)}, ${qty}, ${s.par}, "${money(s.unit, p.currency)}")`;
  }).join("\n");
  const refs = items.map((_, n) => `a${n}`).join(", ");
  const lowCount = items.filter((s) => s.qty <= s.par / 2).length;
  return [
    `root = Stack("Stock", "Seeded bakery stock plus anything your Stock purchases add. Sales cut flour automatically.", [hero, alerts, verdict])`,
    `hero = Stat("Low stock", "${lowCount} items", "Order by Thursday for Saturday market · ${todayLabel()}")`,
    `alerts = Section("Stock levels", [${refs}])`,
    alerts,
    `verdict = Note("Verdict: draft orders for the low items today and Saturday is covered. Imported Stock lines from your bank statement appear here too.")`,
  ].join("\n");
}

function calendarProgram(p: BusinessProfile, data?: ImportedData): string {
  const evs = data?.events || [];
  return [
    `root = Stack("Calendar", "Market days, filing deadlines and meetings — from your calendar and compliance agent.", [hero, week, imp, connectRow, verdict])`,
    `hero = Stat("Next market", "Saturday · 8am", "Kalk Bay stall 4 — load by 7:15am")`,
    `week = Grid([d1, d2, d3, d4, d5, d6, d7])`,
    `d1 = CalendarDay("Thu", "Wholesale run · flour & eggs", "todo")`,
    `d2 = CalendarDay("Fri", "Bake night · pre-orders boxed", "todo")`,
    `d3 = CalendarDay("Sat", "MARKET DAY · Kalk Bay stall 4", "market")`,
    `d4 = CalendarDay("Sun", "Restock count + cash-up the week", "todo")`,
    `d5 = CalendarDay("Mon", "VAT return deadline (if registered)", "deadline")`,
    `d6 = CalendarDay("Tue", "New loaf test bake", "todo")`,
    `d7 = CalendarDay("Wed", "Supplier orders out", "todo")`,
    `imp = Section(${q(evs.length ? "Your imported / Google events" : "No imported events yet")}, [${evs.map((_, i) => `ce${i}`).join(", ")}])`,
    evs.map((e, i) => `ce${i} = CalendarDay(${q(e.when)}, ${q(e.title)}, "todo")`).join("\n"),
    `connectRow = Grid([ca])`,
    `ca = ActionButton("Import calendar (.ics) from the sidebar", "connect-google", true)`,
    `verdict = Note("Verdict: Saturday is staffed, stocked and on the calendar. Permit deadlines appear here after you tap Add to calendar in Permits.")`,
  ].join("\n");
}

/** CSV export of the full ledger (seed + imports). */
export function ledgerCSV(profile: BusinessProfile, extra: LedgerLine[]): string {
  const rows = [...extra, ...SEED_LEDGER].map((l) => [l.date, `"${l.desc.replace(/"/g, '""')}"`, l.category, l.dir, l.amount, l.conf].join(","));
  return ["date,description,category,direction,amount,confidence", ...rows].join("\n");
}
