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
  bank: "FNB ···· 4821", yearEnd: "28 Feb 2027", currency: "R", brand: "#171717", brandColors: ["#171717", "#c98a4b"], logo: "/demo/logo-1.png", extra: {},
};

export interface LedgerLine { date: string; desc: string; category: string; amount: number; dir: "in" | "out"; conf: number }

export const SEED_LEDGER: LedgerLine[] = [
  { date: "9 Dec 2026", desc: "Bank fees", category: "Bank fees", amount: 35, dir: "out", conf: 99 },
  { date: "8 Dec 2026", desc: "Packaging — cake boxes & bags", category: "Packaging", amount: 96, dir: "out", conf: 93 },
  { date: "7 Dec 2026", desc: "Petrol — supplier run", category: "Transport", amount: 130, dir: "out", conf: 92 },
  { date: "5 Dec 2026", desc: "Saturday market sales", category: "Sales", amount: 640, dir: "in", conf: 98 },
  { date: "5 Dec 2026", desc: "Stall fees — Kalk Bay market", category: "Market fees", amount: 300, dir: "out", conf: 96 },
  { date: "3 Dec 2026", desc: "Online order — choc-chip cookies", category: "Sales", amount: 195, dir: "in", conf: 96 },
  { date: "2 Dec 2026", desc: "Flour & butter — MetroWholesale", category: "Stock", amount: 184, dir: "out", conf: 94 },
  { date: "1 Dec 2026", desc: "Tuesday farm-stall sales", category: "Sales", amount: 480, dir: "in", conf: 98 },
  { date: "21 Nov 2026", desc: "Wages — Saturday helper", category: "Wages", amount: 400, dir: "out", conf: 97 },
  { date: "19 Nov 2026", desc: "Bank fees", category: "Bank fees", amount: 45, dir: "out", conf: 99 },
  { date: "17 Nov 2026", desc: "Electricity top-up", category: "Utilities", amount: 120, dir: "out", conf: 89 },
  { date: "15 Nov 2026", desc: "Online order — birthday cake", category: "Sales", amount: 480, dir: "in", conf: 95 },
  { date: "14 Nov 2026", desc: "Saturday market sales", category: "Sales", amount: 725, dir: "in", conf: 98 },
  { date: "9 Nov 2026", desc: "Stall fees — Kalk Bay market", category: "Market fees", amount: 300, dir: "out", conf: 96 },
  { date: "7 Nov 2026", desc: "Saturday market sales", category: "Sales", amount: 640, dir: "in", conf: 98 },
  { date: "5 Nov 2026", desc: "Petrol — market run", category: "Transport", amount: 150, dir: "out", conf: 92 },
  { date: "4 Nov 2026", desc: "Corner Store cash slip", category: "Sales", amount: 86, dir: "in", conf: 61 },
  { date: "3 Nov 2026", desc: "Flour & eggs — MetroWholesale", category: "Stock", amount: 212, dir: "out", conf: 94 },
];

/** THE money formatter: R1,931 · −R212 (minus before the R) · +R704. Used everywhere. */
export function formatMoney(n: number, cur = "R", signed = false): string {
  const v = Math.round(Math.abs(n)).toLocaleString("en-US");
  if (n < 0) return `−${cur}${v}`;
  return signed ? `+${cur}${v}` : `${cur}${v}`;
}
const MONTH_IDX: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
export function lineMonth(date: string): number { const m = String(date).match(/Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/); return m ? MONTH_IDX[m[0]] : new Date().getMonth(); }
export function linesForMonth(lines: LedgerLine[], monthIdx: number): LedgerLine[] { return lines.filter((l) => lineMonth(l.date) === monthIdx); }

const q = (s: string) => `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

export type AgentId = "overview" | "profile" | "books" | "financials" | "ads" | "compliance" | "registration" | "stock" | "calendar" | "answer" | "library";

export function classify(prompt: string): AgentId {
  const p = prompt.toLowerCase();
  if (/(logo|profile|brand|business details|setup|onboard)/.test(p)) return "profile";
  if (/(fill|complete)\s+(it|this|the form|in the form)|fill it in|complete (the|this) form/.test(p)) return "compliance";
  if (/(what did i (make|earn)|how much did i (make|earn)|last month|last month.*(make|earn|made)|earnings|did i make)/.test(p)) return "answer";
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

const money = (n: number, cur = "R") => formatMoney(n, cur);
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export function monthLabel(offset = 0): string { const d = new Date(); d.setMonth(d.getMonth() + offset); return MONTHS[d.getMonth()] || ""; }
export function todayLabel(): string { const d = new Date(); return `${d.getDate()} ${MONTHS[d.getMonth()] || ""} ${d.getFullYear()}`; }

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Days until the next market day (profile's MarketDay, default Saturday), computed from today — never hardcoded. */
export function marketCountdown(p?: BusinessProfile, now = new Date()): { dayName: string; days: number; label: string; dateLabel: string } {
  const wanted = WEEKDAYS.indexOf(p?.extra?.["MarketDay"] || "Saturday");
  const targetDow = wanted >= 0 ? wanted : 6;
  const days = (targetDow - now.getDay() + 7) % 7;
  const target = new Date(now); target.setDate(now.getDate() + days);
  const dateLabel = `${target.getDate()} ${MONTHS[target.getMonth()] || ""} ${target.getFullYear()}`;
  const label = days === 0 ? "Today" : days === 1 ? "Tomorrow" : `${days} days away`;
  return { dayName: WEEKDAYS[targetDow], days, label, dateLabel };
}

export interface ProgramOpts { reviews?: string[]; permits?: Record<string, string>; regSteps?: { title: string; detail: string }[]; adBatch?: number; productName?: string; neuronsLeft?: number | null; cloudflareConfigured?: boolean; stockItems?: { name: string; qty: number; par: number; unit: number }[]; userEvents?: { title: string; when: string; notes?: string }[] }
export function programFor(prompt: string, profile: BusinessProfile, extra: LedgerLine[] = [], data?: ImportedData, opts: ProgramOpts = {}): string {
  const { reviews = [], permits = {}, regSteps, adBatch = 0, productName, neuronsLeft, stockItems, userEvents } = opts;
  const agent = classify(prompt);
  switch (agent) {
    case "profile": return profileProgram(profile);
    case "books": return booksProgram(profile, extra, data, reviews);
    case "financials": return financialsProgram(profile, extra, data);
    case "ads": return adsProgram(profile, adBatch, productName, neuronsLeft);
    case "compliance": return complianceProgram(profile, permits);
    case "registration": return registrationProgram(profile, regSteps);
    case "stock": return stockProgram(profile, extra, stockItems || []);
    case "calendar": return calendarProgram(profile, data, userEvents || []);
    case "answer": return earningsProgram(profile, extra);
    default: return overviewProgram(profile, extra, data, opts);
  }
}

function totals(lines: LedgerLine[]) {
  const inc = lines.filter((l) => l.dir === "in").reduce((s, l) => s + l.amount, 0);
  const out = lines.filter((l) => l.dir === "out").reduce((s, l) => s + l.amount, 0);
  return { inc, out, net: inc - out };
}

function overviewProgram(p: BusinessProfile, extra: LedgerLine[], data?: ImportedData, opts: ProgramOpts = {}): string {
  const all = [...extra, ...SEED_LEDGER];
  const thisMonth = linesForMonth(all, new Date().getMonth());
  const t = totals(thisMonth.length ? thisMonth : all);
  const reviewLeft = 2 - (opts.reviews || []).length;
  const stockAll = [...DEMO_STOCK, ...(opts.stockItems || [])];
  const low = stockAll.filter((s) => s.qty <= s.par / 2);
  return [
    `root = Stack(${q("Good morning, " + p.name)}, "Today is ${todayLabel()}. One business profile feeds every agent. Pick a job — or ask for anything above.", [hero, agents, inbox, verdict])`,
    `hero = Grid([s1, s2, s3])`,
    `s1 = Stat("${monthLabel()} net", "${formatMoney(t.net, p.currency, true)}", "Sales ${money(t.inc, p.currency)} · costs ${money(t.out, p.currency)}")`,
    `s2 = Stat("Needs review", "${Math.max(0, reviewLeft)} lines", "${reviewLeft > 0 ? "Low-confidence bank lines waiting for one tap" : "All review lines accepted"}")`,
    `s3 = Stat("Low stock", "${low.length} items", "${low.length ? low.slice(0, 3).map((s) => s.name.split(" (")[0]).join(", ") : "Nothing below reorder level"}")`,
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
  const all = [...extra, ...SEED_LEDGER];
  const lines = linesForMonth(all, new Date().getMonth());
  const t = totals(lines);
  const rows = lines.map((l, i) => `l${i} = LedgerRow(${q(l.date)}, ${q(l.desc)}, ${q(l.category)}, ${q(money(l.amount, p.currency))}, ${q(l.dir)}, ${l.conf})`);
  const importedNote = data && data.txns.length ? `${data.txns.length} lines from your imported statement are filed below.` : `Seeded ${monthLabel()} lines — import a statement or snap a slip to add yours.`;
  return [
    `root = Stack("Books — this month", "${importedNote} Low-confidence lines get one-tap review.", [hero, review, upload, rows, actions, verdict])`,
    `hero = Grid([s1, s2, s3])`,
    `s1 = Stat("Money in", "${money(t.inc, p.currency)}", "from ${lines.filter((l) => l.dir === "in").length} lines")`,
    `s2 = Stat("Money out", "${money(t.out, p.currency)}", "all spending this month")`,
    `s3 = Stat("Net", "${formatMoney(t.net, p.currency, true)}", "money in minus money out")`,
    `${accepted.length >= 2 ? `review = Note("All review lines accepted — saved.")` : `review = Section("Needs your eyes", [${[accepted.includes("Corner Store cash slip") ? null : "r1", accepted.includes("Neighbour payment") ? null : "r2"].filter(Boolean).join(", ")}])`}`,
    `r1 = ReviewCard("Corner Store cash slip — ${money(86, p.currency)}", "Photo of a till slip. Category read at 61% — a cash sale, likely.", "Sales", "Accept")`,
    `r2 = ReviewCard("Neighbour payment — ${money(150, p.currency)}", "Bank line with no reference. Wages, or a loan repaid?", "Wages", "Accept")`,
    `upload = Section("Add proof", [up])`,
    `up = DocumentUpload("Drop a cash slip photo or bank statement", "PDF, CSV or photo — we read every line")`,
    `rows = Section("Ledger", [${lines.map((_, i) => `l${i}`).join(", ")}])`,
    ...rows,
    `actions = ActionButton("Export CSV for Xero / Sage / QuickBooks", "export-csv", true)`,
    `verdict = Note(${q(accepted.length >= 2 ? `Verdict: all review lines accepted — ${monthLabel()} files itself.` : `Verdict: accept the ${2 - accepted.length} review line${2 - accepted.length === 1 ? "" : "s"} and ${monthLabel()} files itself. Nothing to type twice — sales here also cut your stock.`)} )`,
  ].join("\n");
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function financialsProgram(p: BusinessProfile, extra: LedgerLine[], data?: ImportedData): string {
  const now = new Date();
  const all = [...extra, ...SEED_LEDGER];
  const lines = linesForMonth(all, new Date().getMonth());
  const t = totals(lines);
  const by = (cat: string) => lines.filter((l) => l.category === cat && l.dir === "out").reduce((s, l) => s + l.amount, 0);
  const cur = p.currency;
  const trendVals = [1197, 1429, 1352, 1757, 1931];
  const trendLabels = ["Jul", "Aug", "Sep", "Oct", "Nov"];
  if (new Date().getMonth() === 11) { trendVals.push(t.inc); trendLabels.push("Dec"); }
  const budgetCats: [string, number][] = [["Stock", by("Stock")], ["Packaging", by("Packaging")], ["Market fees", by("Market fees")], ["Transport", by("Transport")], ["Bank fees", by("Bank fees")]];
  return [
    `root = Stack("Financials & budget", "Built live from your ledger — ${lines.length} lines this month. Export carries your logo and brand colour.", [hero, stmt, trend, budget, reports, verdict])`,
    `hero = Grid([s1, s2, s3])`,
    `s1 = Stat("Revenue", "${money(t.inc, cur)}", "this month")`,
    `s2 = Stat("Gross profit", "${money(Math.max(0, t.inc - by("Stock")), cur)}", "after stock costs")`,
    `s3 = Stat("Net", "${formatMoney(t.net, cur, true)}", "cash flow summary below")`,
    `stmt = Section("Income statement — ${monthLabel()}", [i1, i2, i3, i4, i5])`,
    `i1 = StatementLine("Sales revenue", "${money(t.inc, cur)}", false)`,
    `i2 = StatementLine("Cost of sales (stock)", "${formatMoney(-by("Stock"), cur)}", false)`,
    `i3 = StatementLine("Market fees, transport, wages & utilities", "${formatMoney(-(by("Market fees") + by("Rent") + by("Transport") + by("Wages") + by("Utilities")), cur)}", false)`,
    `i4 = StatementLine("Bank fees, packaging & other", "${formatMoney(-(by("Bank fees") + by("Packaging") + by("Other")), cur)}", false)`,
    `i5 = StatementLine("Net profit", "${formatMoney(t.net, cur, true)}", true)`,
    `trend = BarChart("Sales by month", ${q(trendLabels.join(","))}, ${q(trendVals.join(","))}, ${q(cur)})`,
    `budget = Section("Budget — ${monthLabel(1)} (drag to edit)", [${budgetCats.map((_, i) => `b${i + 1}`).join(", ")}])`,
    ...budgetCats.map(([label, actual], i) => { const v = actual > 0 ? Math.round(actual * 1.1) : 150; return `b${i + 1} = BudgetSlider(${q(label)}, ${v}, ${Math.max(400, v * 2)}, ${q(money(actual, cur))}, ${q(cur)})`; }),
    `reports = Section("Reports — pick dates, download branded PDFs", [rp])`,
    `rp = ReportPicker("${iso(new Date(now.getFullYear(), now.getMonth(), 1))}", "${iso(new Date(now.getFullYear(), now.getMonth() + 1, 0))}")`,
    `verdict = Note("Verdict: ${monthLabel()} made ${formatMoney(t.net, cur, true)}. The ${monthLabel(1)} budget is set from real spending — tweak any slider and export.")`,
  ].join("\n");
}

/** Deterministic answer card for "what did I make last month?" — computed from the ledger, never typed by a model. */
export function earningsProgram(p: BusinessProfile, extra: LedgerLine[] = []): string {
  const all = [...extra, ...SEED_LEDGER];
  const now = new Date(); const prevIdx = (now.getMonth() + 11) % 12;
  const prevLabel = MONTHS[prevIdx];
  const lines = linesForMonth(all, prevIdx);
  const sales = lines.filter((l) => l.dir === "in");
  const costs = lines.filter((l) => l.dir === "out");
  const inc = sales.reduce((s, l) => s + l.amount, 0);
  const out = costs.reduce((s, l) => s + l.amount, 0);
  const top = [...sales].sort((a, b) => b.amount - a.amount).slice(0, 3);
  const byCat = (c: string) => costs.filter((l) => l.category === c).reduce((s, l) => s + l.amount, 0);
  return [
    `root = Stack(${q(`${prevLabel} earnings for ${p.name}`)}, ${q(`Last month (${prevLabel} ${now.getFullYear()}) from your ledger — ${lines.length} lines. Today is ${todayLabel()}.`)}, [hero, stmt, topsec, act, verdict])`,
    `hero = Grid([s1, s2, s3])`,
    `s1 = Stat("Sales — ${prevLabel}", "${money(inc, p.currency)}", "from ${sales.length} sale lines")`,
    `s2 = Stat("Costs — ${prevLabel}", "${formatMoney(-out, p.currency)}", "stock, fees, transport, wages")`,
    `s3 = Stat("Net — ${prevLabel}", "${formatMoney(inc - out, p.currency, true)}", "sales minus costs")`,
    `stmt = Section("Income statement — ${prevLabel}", [i1, i2, i3, i4, i5])`,
    `i1 = StatementLine("Sales revenue", "${money(inc, p.currency)}", false)`,
    `i2 = StatementLine("Cost of sales (stock)", "${formatMoney(-byCat("Stock"), p.currency)}", false)`,
    `i3 = StatementLine("Market fees, transport, wages & utilities", "${formatMoney(-(byCat("Market fees") + byCat("Transport") + byCat("Wages") + byCat("Utilities") + byCat("Rent")), p.currency)}", false)`,
    `i4 = StatementLine("Bank fees & other", "${formatMoney(-(byCat("Bank fees") + byCat("Other")), p.currency)}", false)`,
    `i5 = StatementLine("Net profit — ${prevLabel}", "${formatMoney(inc - out, p.currency, true)}", true)`,
    `topsec = Section("Top sales — ${prevLabel}", [${top.map((_, i) => `t${i}`).join(", ")}])`,
    ...top.map((l, i) => `t${i} = LedgerRow(${q(l.date)}, ${q(l.desc)}, ${q(l.category)}, ${q(money(l.amount, p.currency))}, "in", ${l.conf})`),
    `verdict = Note(${q(`Verdict: ${prevLabel} net was ${formatMoney(inc - out, p.currency, true)} on sales of ${money(inc, p.currency)} — computed from your ledger lines, nothing typed twice.`)})`,
    `act = ActionButton("Open Financials & budget", "goto-financials", true)`,
  ].join("\n");
}
function adsNeuronLine(neuronsLeft?: number | null): string {
  if (neuronsLeft == null) return "AI images left today: checking…";
  if (neuronsLeft <= 0) return "Today's free image credits are used up. Showing your saved designs; new ones unlock at 02:00 SAST.";
  return `AI images left today: ${Math.floor(neuronsLeft)}`;
}
function adsProgram(p: BusinessProfile, batch = 0, productName?: string, neuronsLeft?: number | null): string {
  const heads = [["Fresh at the Saturday market","Still warm. Still here.","New batch Saturdays","Market day · Kalk Bay"],["Baked Friday. Gone by Saturday.","Weekend cakes — pre-order now","20 loaves only","Stall 4 · follow the smell"]];
  const H = heads[batch % heads.length];
  const neuronLine = adsNeuronLine(neuronsLeft);
  const mkt = marketCountdown(p);
  const heroSub = mkt.days === 0 ? `Market day at stall 4 — doors 8am, load by 7:15am · ${mkt.dateLabel}` : `Post today and the stall sells out by 11am — ${mkt.dayName} ${mkt.dateLabel}`;
  return [
    `root = Stack("Ad agent", "Your real product photos + logo + brand = four ready variations. Pick photos in Product Library, generate, then click any ad to enlarge or Edit it.", [hero, nline, upload, genrow, verdict])`,
    `hero = Stat(${q(`${mkt.dayName} market`)}, ${q(mkt.label)}, ${q(heroSub)})`,
    `nline = Note(${q(neuronLine)})`,
    `upload = Section("Your product", [up])`,
    `up = DocumentUpload("Drop a product photo", "A croissant on a board is perfect — we use it as the hero")`,
    `genrow = ActionButton("Generate 4 ads with AI", "generate-ads", true)`,
    `verdict = Note("Verdict: pick one, copy the caption, post it. The logo and colours are already ${p.name}'s.")`,
  ].join("\n");
}

function complianceProgram(p: BusinessProfile, permits: Record<string, string> = {}): string {
  const missing = !p.extra["Municipality"];
  return [
    `root = Stack("Permits & forms", "Likely paperwork for a market food stall — tracked in one checklist, filled from your profile. Drop any PDF form here and Errand fills it.", [checks, form, preview, actions, verdict])`,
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
    `actions = Section("Fill your own form", [da, df, du])`,
    `da = ActionButton("Download filled vendor permit (PDF)", "download-form", false)`,
    `df = ActionButton("Fill my dropped form from my profile", "fill-uploaded-form", true)`,
    `du = DocumentUpload("Drop a PDF permit / application form", "Then tap Fill — values land beside each label, signature stays blank")`,
    `verdict = Note("Verdict: drop any PDF form above, tap Fill, and Errand writes your profile details onto it. You check, sign and submit.")`,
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
    `verdict = Note("Verdict: co-pilot mode — Errand prepares everything, you press the final buttons on the official registry. Keep tax invoices for every purchase.")`,
  ].join("\n");
}

export const DEMO_STOCK = [
  { name: "Bread flour 25kg", qty: 3, par: 8, unit: 18 },
  { name: "Butter 500g blocks", qty: 4, par: 10, unit: 7 },
  { name: "Sugar 25kg", qty: 6, par: 10, unit: 14 },
  { name: "Free-range eggs (trays)", qty: 2, par: 6, unit: 9 },
  { name: "Cake boxes (flat)", qty: 40, par: 100, unit: 1 },
];

function stockProgram(p: BusinessProfile, extra: LedgerLine[] = [], userItems: { name: string; qty: number; par: number; unit: number }[] = []): string {
  const sales = extra.filter((l) => l.dir === "in").length;
  const purchases = extra.filter((l) => l.dir === "out" && l.category === "Stock");
  const dynamic = purchases.slice(0, 3).map((l, i) => ({ name: l.desc, qty: 1, par: 5, unit: l.amount, dyn: i }));
  const items = [...DEMO_STOCK.map((s, i) => ({ ...s, dyn: -1, idx: i })), ...userItems.map((s, i) => ({ ...s, dyn: -1, idx: DEMO_STOCK.length + i })), ...dynamic.map((d) => ({ ...d, idx: DEMO_STOCK.length + userItems.length + d.dyn }))];
  const alerts = items.map((s, n) => {
    const qty = s.dyn === -1 && s.name.startsWith("Bread flour") ? Math.max(0, s.qty - sales) : s.qty;
    return `a${n} = StockAlert(${q(s.name)}, ${qty}, ${s.par}, "${money(s.unit, p.currency)}")`;
  }).join("\n");
  const refs = items.map((_, n) => `a${n}`).join(", ");
  const lowCount = items.filter((s) => s.qty <= s.par / 2).length;
  const mktNow = marketCountdown(p);
  const orderLine = mktNow.days === 0 ? `Market day today — bake what you can · ${todayLabel()}` : mktNow.days === 1 ? `Order today for tomorrow's market · ${todayLabel()}` : `Order by Thursday for Saturday market · ${todayLabel()}`;
  const restockCost = items.reduce((sum, s) => sum + Math.max(0, s.par - s.qty) * s.unit, 0);
  return [
    `root = Stack("Stock", "Seeded bakery stock plus anything your Stock purchases add. Sales cut flour automatically.", [hero, alerts, verdict])`,
    `hero = Grid([h1, h2])`,
    `h1 = Stat("Low stock", "${lowCount} items", ${q(orderLine)})`,
    `h2 = Stat("Restock to par", "${money(restockCost, p.currency)}", "bring every item back to par level")`,
    `alerts = Section("Stock levels", [${refs}])`,
    alerts,
    `verdict = Note("Verdict: draft orders for the low items today and Saturday is covered. Imported Stock lines from your bank statement appear here too.")`,
  ].join("\n");
}

function calendarProgram(p: BusinessProfile, data?: ImportedData, userEvents: { title: string; when: string; notes?: string }[] = []): string {
  const evs = [...(data?.events || []), ...userEvents.map((e) => ({ title: e.notes ? `${e.title} — ${e.notes}` : e.title, when: e.when }))];
  const MONTHS_L = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const WD = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  const nowD = new Date(); const monday = new Date(nowD); monday.setDate(nowD.getDate() - ((nowD.getDay() + 6) % 7));
  const weekPlan: Record<number, { label: string; kind: string }> = { 0: { label: "Wholesale run · flour & eggs", kind: "todo" }, 1: { label: "Bake night · pre-orders boxed", kind: "todo" }, 2: { label: "New loaf test bake", kind: "todo" }, 3: { label: "Restock count + cash-up the week", kind: "todo" }, 4: { label: "VAT return deadline", kind: "deadline" }, 5: { label: "MARKET DAY · Kalk Bay stall 4", kind: "market" }, 6: { label: "Supplier orders out", kind: "todo" } };
  const weekDays = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); const plan = weekPlan[i]; return { day: `${WD[d.getDay()]} ${d.getDate()} ${MONTHS_L[d.getMonth()]}`, label: plan.label, kind: plan.kind }; });
  const mktCal = marketCountdown(p, nowD);
  return [
    `root = Stack("Calendar", "Market days, filing deadlines and meetings — from your calendar and compliance agent.", [hero, week, imp, connectRow, verdict])`,
    `hero = Stat("Next market", ${q(`${mktCal.label} · ${mktCal.dayName} ${mktCal.dateLabel}`)}, "Kalk Bay stall 4, doors 8am — load by 7:15am")`,
    `week = Grid([d1, d2, d3, d4, d5, d6, d7])`,
    ...weekDays.map((d, i) => `d${i + 1} = CalendarDay(${q(d.day)}, ${q(d.label)}, ${q(d.kind)})`),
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
