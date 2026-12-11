"use client";
import "@openuidev/react-ui/styles/index.css";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Renderer } from "@openuidev/react-lang";
import gsap from "gsap";
import {
  LayoutGrid, Briefcase, BookOpen, TrendingUp, Megaphone, ShieldCheck, FileCheck2,
  Package, CalendarDays, Sparkles, ArrowRight, Check, AlertTriangle, RefreshCw, Link2, Unlink, Image as ImageIcon,
} from "lucide-react";
import { library } from "@/lib/errand-library";
import { programFor, classify, ledgerCSV, formatMoney, DEMO_PROFILE, SEED_LEDGER, DEMO_STOCK, monthLabel, type BusinessProfile, type LedgerLine, type AgentId, type ProgramOpts } from "@/lib/programs";
import { parseBankCSV, parseICS, parseEmails, type ImportedData } from "@/lib/importers";
/* PDF library is lazy-loaded at each download site (route-level code splitting). */
const loadPdf = () => import("@/lib/pdf");
import { store } from "@/lib/store";

type Done = { id: number; text: string; time: string };
type ActionStatus = { tone: "loading" | "success" | "error"; msg: string; retry?: () => void } | null;
type AdGen = { img: string; headline: string; caption: string; prompt?: string; suggestedPrompt?: string; cleanImg?: string; productName?: string; productIds?: string[]; mode?: string; hashtags?: string; cta?: string; sugHeadline?: string; sugCaption?: string; format?: string; designScore?: number };
type Product = { id: string; name: string; price: string; unit?: string; photo: string; cutout: string; use: boolean };
type Weekly = { enabled: boolean; day: string; time: string };

const AGENTS: { id: AgentId; label: string; prompt: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", prompt: "What needs me today?", icon: <LayoutGrid size={17} /> },
  { id: "profile", label: "Profile & logo", prompt: "Generate a logo for my business", icon: <Briefcase size={17} /> },
  { id: "books", label: "Books", prompt: "Show the books ledger and review lines", icon: <BookOpen size={17} /> },
  { id: "financials", label: "Financials", prompt: "Income statement, trend and December budget", icon: <TrendingUp size={17} /> },
  { id: "ads", label: "Ad agent", prompt: "Make ads for Saturday market", icon: <Megaphone size={17} /> },
  { id: "compliance", label: "Permits & forms", prompt: "Vendor permit application form", icon: <ShieldCheck size={17} /> },
  { id: "registration", label: "Registration", prompt: "Guide me through company registration", icon: <FileCheck2 size={17} /> },
  { id: "stock", label: "Stock", prompt: "Low stock levels and reorder", icon: <Package size={17} /> },
  { id: "calendar", label: "Calendar", prompt: "Show my calendar week and market day", icon: <CalendarDays size={17} /> },
];

const PROFILE_KEY = "errand-profile-v1";
const emptyProfile: BusinessProfile = {
  name: "", tradingName: "", industry: "", description: "", address: "", ownerName: "", ownerId: "",
  ownerContact: "", regNo: "", taxNo: "", vatNo: "", bank: "", yearEnd: "28 Feb 2027", currency: "R", brand: "#171717", extra: {},
};

function categoryFor(desc: string, dir: string): string {
  if (dir === "in") return "Sales";
  const d = desc.toLowerCase();
  if (/(flour|egg|butter|stock|wholesale|ingredients|metro)/.test(d)) return "Stock";
  if (/(rent|stall)/.test(d)) return "Rent";
  if (/(petrol|fuel|transport)/.test(d)) return "Transport";
  if (/(wage|salary|helper)/.test(d)) return "Wages";
  if (/(electric|water|utilities)/.test(d)) return "Utilities";
  if (/(fee|bank)/.test(d)) return "Bank fees";
  return "Other";
}
const lineKey = (l: { date: string; desc: string; amount: number }) => `${l.date}|${l.desc.toLowerCase().trim()}|${Math.round(l.amount)}`;

export const DEMO_PRODUCTS: Product[] = [
  { id: "demo-cookies", name: "Choc-chip cookies", price: "65", unit: "per box of 12", photo: "/demo/product-cookies.png", cutout: "/demo/product-cookies.png", use: true },
  { id: "demo-sourdough", name: "Sourdough loaf", price: "55", unit: "each", photo: "/demo/product-sourdough.png", cutout: "/demo/product-sourdough.png", use: true },
  { id: "demo-rusks", name: "Buttermilk rusks", price: "85", unit: "per 500 g box", photo: "/demo/product-rusks.png", cutout: "/demo/product-rusks.png", use: true },
];
const DEMO_ADS: AdGen[] = [1, 2, 3, 4].map((n) => ({
  img: `/demo/ad-${n}.png`, headline: ["Fresh choc-chip cookies Saturday", "Sourdough, still warm at 8am", "Buttermilk rusks for market day", "Baked Friday. Gone by Saturday."][n - 1],
  caption: "", cleanImg: `/demo/clean-${n}.png`, productName: ["Choc-chip cookies", "Sourdough loaf", "Buttermilk rusks", "Choc-chip cookies"][n - 1], mode: "real", format: "square", designScore: 100,
}));
const QUOTA_MSG = "Today's free image credits are used up. Showing your saved designs; new ones unlock at 02:00 SAST.";
const isQuotaError = (m: string) => /neuron|quota|daily free|allocation|used up/i.test(m);
const friendlyAiError = (m: string) => isQuotaError(m) ? QUOTA_MSG : m;

async function extractColors(dataUrl: string): Promise<string[]> {
  try {
    const img = new Image(); img.src = dataUrl; await img.decode();
    const cv = document.createElement("canvas"); cv.width = 48; cv.height = 48;
    const cx = cv.getContext("2d", { willReadFrequently: true }); if (!cx) return [];
    cx.drawImage(img, 0, 0, 48, 48);
    const px = cx.getImageData(0, 0, 48, 48).data; const counts = new Map<string, number>();
    for (let i = 0; i < px.length; i += 16) {
      const r = px[i], g = px[i + 1], b = px[i + 2], a = px[i + 3];
      if (a < 200 || (r > 245 && g > 245 && b > 245)) continue;
      const hex = `#${[r, g, b].map((v) => Math.round(v / 16) * 16 >= 256 ? "ff" : (Math.round(v / 16) * 16).toString(16).padStart(2, "0")).join("")}`;
      counts.set(hex, (counts.get(hex) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c);
  } catch { return []; }
}

interface ErrandDetail { id: string; label?: string; brand?: string; fileName?: string; fields?: Record<string, string>; logoDataUrl?: string; dataUrl?: string; content?: string; status?: string }

export default function Page() {
  const [hydrated, setHydrated] = useState(false);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [draft, setDraft] = useState<BusinessProfile>(emptyProfile);
  const [input, setInput] = useState("");
  const [program, setProgram] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [mode, setMode] = useState<string>("");
  const [active, setActive] = useState<AgentId>("overview");
  const [done, setDone] = useState<Done[]>([]);
  const [showDone, setShowDone] = useState(false);
  const [extra, setExtra] = useState<LedgerLine[]>([]);
  const [imported, setImported] = useState<ImportedData>({ events: [], txns: [], emails: [] });
  const [reviews, setReviews] = useState<string[]>([]);
  const [permits, setPermits] = useState<Record<string, string>>({});
  const [productPhoto, setProductPhoto] = useState<string>("");
  const [productName, setProductName] = useState("");
  const [generatedAds, setGeneratedAds] = useState<AdGen[]>([]);
  const [uploads, setUploads] = useState<{ name: string; preview?: string }[]>([]);
  const [formUpload, setFormUpload] = useState<{ name: string; dataUrl: string } | null>(null);
  const formUploadRef = useRef<{ name: string; dataUrl: string } | null>(null);
  const [formQuestions, setFormQuestions] = useState<import("@/lib/pdf").FormQuestion[] | null>(null);
  const [formAnswers, setFormAnswers] = useState<Record<string, string>>({});
  const qInp: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #d4d4d4", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600, marginTop: 6, display: "block" };
  const [pendingLines, setPendingLines] = useState<LedgerLine[]>([]);
  const [regSteps, setRegSteps] = useState<{ title: string; detail: string }[]>([]);
  const [regUrl, setRegUrl] = useState("");
  const [status, setStatus] = useState<ActionStatus>(null);
  const [missingKeys, setMissingKeys] = useState<string[]>([]);
  const [googleOn, setGoogleOn] = useState(false);
  const [showConnections, setShowConnections] = useState(false);
  const [neuronsLeft, setNeuronsLeft] = useState<number | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [adsTab, setAdsTab] = useState<"create" | "library">("create");
  const [adMode, setAdMode] = useState<"real" | "restyle">("real");
  const [adError, setAdError] = useState<string | null>(null);
  const [editProdId, setEditProdId] = useState<string | null>(null);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<{ headline: string; caption: string; hashtags: string; cta: string; prompt: string; mode: string; productIds: string[] } | null>(null);
  const [lightbox, setLightbox] = useState<{ list: AdGen[]; idx: number; source: "gen" | "inbox" } | null>(null);
  const [lbFormat, setLbFormat] = useState("square");
  const [lbBusy, setLbBusy] = useState(false);
  const [lbScale, setLbScale] = useState(1);
  const lbPinch = useRef(0);
  const addPhotosRef = useRef<HTMLInputElement>(null);
  const takePhotoRef = useRef<HTMLInputElement>(null);
  const [userStock, setUserStock] = useState<{ name: string; qty: number; par: number; unit: number }[]>([]);
  const [userEvents, setUserEvents] = useState<{ title: string; when: string; notes?: string }[]>([]);
  const [thread, setThread] = useState<{ role: "user" | "agent"; text?: string; program?: string }[]>([]);
  const [threadMode, setThreadMode] = useState(false);
  const [stockForm, setStockForm] = useState({ name: "", unit: "", par: "5", qty: "0", cost: "" });
  const [eventForm, setEventForm] = useState({ title: "", date: "", time: "09:00", notes: "" });
  const [profileForm, setProfileForm] = useState<{ name: string; phone: string; email: string; address: string; website: string; instagram: string; marketDay: string; marketTime: string } | null>(null);
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightbox(null);
      if (e.key === "ArrowRight") setLightbox((lb) => lb ? { ...lb, idx: (lb.idx + 1) % lb.list.length } : lb);
      if (e.key === "ArrowLeft") setLightbox((lb) => lb ? { ...lb, idx: (lb.idx - 1 + lb.list.length) % lb.list.length } : lb);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox !== null]);
  const [adFormat, setAdFormat] = useState("square");
  const [inboxAds, setInboxAds] = useState<AdGen[]>([]);
  const [weekly, setWeekly] = useState<Weekly>({ enabled: false, day: "Saturday", time: "09:00" });
  const [logoPreview, setLogoPreview] = useState<{ before: string; after: string } | null>(null);
  const prevLogoRef = useRef<string | undefined>(undefined);
  const initializedRef = useRef(false);
  const [demoFlag, setDemoFlag] = useState(false);
  const [thesysCalls, setThesysCalls] = useState<number>(() => { try { const u = JSON.parse(localStorage.getItem("errand-thesys-usage") || "{}"); return u.month === new Date().toISOString().slice(0, 7) ? (u.count || 0) : 0; } catch { return 0; } });
  const runRef = useRef(0);
  const activeRuns = useRef(0);
  const lastPrompt = useRef("What needs me today?");

  useEffect(() => {
    const demoParam = new URLSearchParams(location.search).get("demo") === "1";
    if (demoParam) { setDemoFlag(true); document.documentElement.dataset.demo = "1"; }
    const storedProfile = store.get(PROFILE_KEY, null as BusinessProfile | null);
    const savedProfile = storedProfile || (demoParam ? DEMO_PROFILE : null);
    if (demoParam && !storedProfile) saveProfile(DEMO_PROFILE);
    const savedLogo = store.get("errand-logo-data", "");
    setProfile(savedProfile && !savedProfile.logo && savedLogo ? { ...savedProfile, logo: savedLogo } : savedProfile && !savedProfile.logo && demoParam ? { ...savedProfile, logo: DEMO_PROFILE.logo } : savedProfile);
    setExtra(store.get(store.keys.ledgerExtra, []));
    setImported(store.get(store.keys.imported, { events: [], txns: [], emails: [] }));
    setDone(store.get(store.keys.done, []));
    setReviews(store.get(store.keys.reviews, []));
    setPermits(store.get(store.keys.permits, {}));
    setProductPhoto(store.get(store.keys.productPhoto, ""));
    setGeneratedAds(store.get(store.keys.ads, []));
    setUploads(store.get(store.keys.uploads, []));
    { const fu = store.get("errand-form-upload", null as { name: string; dataUrl: string } | null); if (fu?.dataUrl) { setFormUpload(fu); formUploadRef.current = fu; } }
    setRegSteps(store.get(store.keys.regSteps, []));
    setSelectedIds(store.get("errand-selected-products", []));
    setUserStock(store.get("errand-stock-user", []));
    setUserEvents(store.get("errand-events-user", []));
    setThread(store.get("errand-thread", []));
    void (async () => {
      const { idbGetProducts, idbPutProduct } = await import("@/lib/idb");
      const stored = await idbGetProducts();
      if (!stored.length && savedProfile?.name === "Golden Crust Bakes") {
        setProducts(DEMO_PRODUCTS); setSelectedIds(DEMO_PRODUCTS.map((p) => p.id)); store.set("errand-selected-products", DEMO_PRODUCTS.map((p) => p.id));
        for (const p of DEMO_PRODUCTS) void idbPutProduct({ id: p.id, name: p.name, price: p.price, unit: p.unit || "", photo: p.photo, cutout: p.cutout, createdAt: Date.now() }).catch(() => {});
        return;
      }
      if (stored.length) { setProducts(stored.map((p) => ({ ...p, use: true }))); return; }
      const legacy = store.get("errand-products", [] as Product[]);
      if (legacy.length) { setProducts(legacy.map((p) => ({ ...p, cutout: p.cutout || p.photo }))); for (const p of legacy) void (await import("@/lib/idb")).idbPutProduct({ id: p.id, name: p.name, price: p.price, photo: p.photo, cutout: p.cutout || p.photo, createdAt: Date.now() }).catch(() => {}); }
    })();
    setInboxAds(store.get("errand-ads-inbox", []));
    setWeekly(store.get("errand-weekly", { enabled: false, day: "Saturday", time: "09:00" }));
    setProfile((prev) => { if (prev && /····.*····/.test(prev.bank)) { const clean = prev.bank.replace(/\s*····\s*····/, " ····"); const fixed = { ...prev, bank: clean }; store.set(PROFILE_KEY, fixed); return fixed; } return prev; });
    setHydrated(true);
    fetch("/api/health").then((r) => r.json()).then((h) => {
      if (Array.isArray(h.missing)) setMissingKeys(h.missing);
      if (typeof h.neuronsLeftToday === "number") setNeuronsLeft(h.neuronsLeftToday); else if (typeof h.cloudflareNeuronsToday === "number") setNeuronsLeft(Math.max(0, 10000 - h.cloudflareNeuronsToday));
      if (h.googleConfigured) setGoogleOn(false);
    }).catch(() => setMissingKeys(["server health endpoint unreachable"]));
    const q = new URLSearchParams(location.search);
    if (q.get("gcal") === "connected") { setGoogleOn(true); void loadGoogle(); }
    if (q.get("gcal") === "error") setStatus({ tone: "error", msg: "Google connection failed. Check GOOGLE_CLIENT_ID/SECRET and the redirect URI in Google Cloud Console, then retry." });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const optsFor = useCallback((o: Partial<ProgramOpts> = {}): ProgramOpts => ({
    reviews, permits, regSteps: regSteps.length ? regSteps : undefined, productName: productName || undefined, neuronsLeft, stockItems: userStock, userEvents, ...o,
  }), [reviews, permits, regSteps, productName, neuronsLeft, userStock, userEvents]);

  const dataHash = (p: BusinessProfile, ex: LedgerLine[], imp: ImportedData) => {
    const str = JSON.stringify({ p, ex, imp, s: userStock, e: userEvents, r: reviews });
    let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return `${str.length}:${(h >>> 0).toString(36)}`;
  };
  const run = useCallback(async (promptRaw: string, prof?: BusinessProfile, ex?: LedgerLine[], imp?: ImportedData, opts?: ProgramOpts, meta?: { screenId?: AgentId; inThread?: boolean; force?: boolean }) => {
    const prompt = promptRaw.trim(); const p = prof || profile; if (!prompt || !p) return;
    const inThread = !!meta?.inThread;
    const screenId: AgentId = meta?.screenId || classify(prompt);
    lastPrompt.current = prompt;
    const runId = ++runRef.current;
    setInput("");
    const exx = ex ?? extra, impx = imp ?? imported, optx = opts ?? optsFor();
    if (/(fill|complete)\s+(it|this|the form|in the form)|fill it in|complete (the|this) form/i.test(prompt) && formUploadRef.current) {
      setActive("compliance"); setThreadMode(false);
      setProgram(programFor("Vendor permit application form", p, exx, impx, optx));
      void startFill().catch(() => {});
      return;
    }
    const local = programFor(prompt, p, exx, impx, optx);
    const hash = dataHash(p, exx, impx);
    // 1) Instant shell: built-in local screen renders synchronously — never blank.
    setThreadMode(inThread);
    if (inThread) {
      setThread((t) => [...t, { role: "user" as const, text: prompt }, { role: "agent" as const, program: local }].slice(-30));
    } else {
      setProgram(local);
    }
    activeRuns.current++; setStreaming(true);
    const pushAgent = (spec: string) => { if (!spec.trim()) return; if (inThread) setThread((t) => { const n = [...t]; for (let i = n.length - 1; i >= 0; i--) { if (n[i].role === "agent") { n[i] = { ...n[i], program: spec }; break; } } return n; }); else setProgram(spec); };
    try {
      // 2) Cache: same screen + same data hash -> show cached spec instantly, no agent run.
      if (!inThread && !meta?.force) {
        const { idbGetScreen } = await import("@/lib/idb");
        const cached = await idbGetScreen(screenId);
        if (runRef.current !== runId) return;
        if (cached && cached.hash === hash && cached.spec.trim()) { setProgram(cached.spec); setStatus(null); return; }
      }
      // 3) Agent refresh in background with a hard 12s timeout; shell stays on any failure.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      try {
        const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal, body: JSON.stringify({ prompt, profile: p, context: { txns: impx.txns, events: impx.events, emails: impx.emails, stock: [...DEMO_STOCK, ...userStock], neuronsLeft, ledgerExtra: exx, reviews: optx.reviews || [] } }) });
        clearTimeout(timer);
        if (!res.ok || !res.body) throw new Error(`Agent endpoint ${res.status}`);
        const m = res.headers.get("x-errand-mode") || ""; setMode(m);
        const reader = res.body.getReader(); const dec = new TextDecoder(); let acc = "";
        for (;;) {
          const { done: end, value } = await reader.read(); if (end) break;
          if (runRef.current !== runId) return;
          acc += dec.decode(value, { stream: true }); pushAgent(acc);
        }
        if (!acc.trim()) { console.warn("[errand] agent stream empty — keeping local screen"); setStatus(null); }
        else { if (!inThread) { const { idbPutScreen } = await import("@/lib/idb"); void idbPutScreen(screenId, acc, hash); } setStatus(null); }
      } catch (err) {
        clearTimeout(timer);
        if (runRef.current !== runId) return;
        const timedOut = err instanceof DOMException && err.name === "AbortError";
        setStatus({ tone: "error", msg: timedOut ? "Couldn't refresh in 12s — showing the saved screen." : "Couldn't refresh — showing the saved screen.", retry: () => void run(prompt, p, exx, impx, optx, { ...meta, force: true }) });
      }
    } finally { activeRuns.current = Math.max(0, activeRuns.current - 1); setStreaming(activeRuns.current > 0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, extra, imported, optsFor, neuronsLeft, userStock, userEvents, reviews]);

  const runLocal = useCallback((prompt: string, p: BusinessProfile, ex: LedgerLine[], imp: ImportedData, opts: ProgramOpts) => {
    lastPrompt.current = prompt; runRef.current++;
    setThreadMode(false);
    setProgram(programFor(prompt, p, ex, imp, opts)); setStreaming(false); setMode("demo");
    void (async () => { try { const { idbPutScreen } = await import("@/lib/idb"); /* local screens are the locked schema; cache writes happen in run() */ } catch { /* noop */ } })();
  }, []);

  useEffect(() => { if (hydrated && profile && !initializedRef.current) { initializedRef.current = true; void run(`${monthLabel()} — what needs me today?`, profile, undefined, undefined, undefined, { screenId: "overview" }); } }, [profile, hydrated]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prefetch: warm every screen's cache in the background, two at a time, without touching the UI.
  const prefetchedRef = useRef(false);
  useEffect(() => {
    if (!hydrated || !profile || prefetchedRef.current) return; prefetchedRef.current = true;
    void (async () => {
      const { idbGetScreen, idbPutScreen } = await import("@/lib/idb");
      const hash = dataHash(profile, extra, imported);
      const queue = AGENTS.filter((a) => a.id !== "overview");
      for (let i = 0; i < queue.length; i += 2) {
        await Promise.all(queue.slice(i, i + 2).map(async (a) => {
          try {
            const existing = await idbGetScreen(a.id);
            if (existing && existing.hash === hash) return;
            if (!existing) await idbPutScreen(a.id, programFor(a.prompt, profile, extra, imported, optsFor()), hash);
            const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 12000);
            try {
              const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal, body: JSON.stringify({ prompt: a.prompt, profile, context: { txns: imported.txns, events: imported.events, emails: imported.emails, stock: [...DEMO_STOCK, ...userStock], neuronsLeft, ledgerExtra: extra, reviews } }) });
              if (res.ok && res.body) { const txt = await res.text(); if (txt.trim()) await idbPutScreen(a.id, txt, hash); }
            } catch { /* shell cache already stored */ } finally { clearTimeout(t); }
          } catch { /* background warm only */ }
        }));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, profile !== null]);

  useEffect(() => { store.set("errand-thread", thread.slice(-30)); }, [thread]);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => { gsap.fromTo(".dl-in", { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: .65, stagger: .07, ease: "power3.out" }); });
    return () => ctx.revert();
  }, [profile]);

  const notify = useCallback((text: string) => {
    setDone((d) => { const next = d.some((x) => x.text === text) ? d : [{ id: Date.now() + Math.random(), text, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }, ...d]; store.set(store.keys.done, next); return next; });
  }, []);

  // Every agent fetch aborts at 25s and surfaces Retry via fail() — no screen sits on "working" forever.
  const timedFetch = async (url: string, init: RequestInit, ms = 25000) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); try { return await fetch(url, { ...init, signal: c.signal }); } catch (e) { if (e instanceof DOMException && e.name === "AbortError") throw new Error(`Timed out after ${Math.round(ms / 1000)}s — tap Retry.`); throw e; } finally { clearTimeout(t); } };
  // Shrink generated PNGs to JPEG before storing — 4 full PNG data URLs blow the localStorage
  // quota and the Ads Inbox/ads silently failed to persist across reloads.
  const shrinkImage = async (dataUrl: string, maxDim = 900): Promise<string> => { try { const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; }); const scale = Math.min(1, maxDim / Math.max(img.width, img.height)); const cv = document.createElement("canvas"); cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale); cv.getContext("2d")?.drawImage(img, 0, 0, cv.width, cv.height); return cv.toDataURL("image/jpeg", 0.82); } catch { return dataUrl; } };
  // Seeded demo products/ads reference /public paths — the ad API needs data URLs.
  const toDataUrl = async (src: string): Promise<string> => {
    if (!src || src.startsWith("data:")) return src;
    const r = await fetch(src); const b = await r.blob();
    return await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(b); });
  };
  const adProducts = async (picked: Product[]) => Promise.all(picked.map(async (p) => ({ name: p.name, price: p.price, unit: p.unit, cutout: await toDataUrl(p.cutout || p.photo), photo: await toDataUrl(p.photo) })));
  const footerFieldsFor = (p: BusinessProfile) => {
    const shortAddr = p.address?.trim() ? (p.address.trim().length > 34 ? p.address.trim().slice(0, 33) + "…" : p.address.trim()) : "";
    const web = p.extra?.["Website"]?.trim();
    const ig = p.extra?.["Instagram"]?.trim();
    return [
      ...(p.ownerContact?.trim() ? [{ icon: "phone", text: p.ownerContact.trim() }] : []),
      ...(p.extra?.["Email"]?.trim() ? [{ icon: "email", text: p.extra["Email"].trim() }] : []),
      ...(shortAddr ? [{ icon: "area", text: shortAddr }] : []),
      ...(web ? [{ icon: "website", text: web }] : ig ? [{ icon: "website", text: ig }] : []),
    ];
  };
  const persistProduct = async (pr: Product) => {
    const { idbPutProduct } = await import("@/lib/idb");
    await idbPutProduct({ id: pr.id, name: pr.name, price: pr.price, unit: pr.unit || "", photo: pr.photo, cutout: pr.cutout, createdAt: Date.now() });
    // IndexedDB is the primary store. (Supabase Storage mirror requires server keys; see /api/health.)
  };
  const addProductFiles = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return;
    for (const f of imgs) {
      setStatus({ tone: "loading", msg: `Saving ${f.name} — removing background…` });
      const photo = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });
      let cutout = photo;
      try { const { removeBackground } = await import("@/lib/bgremove"); cutout = await removeBackground(photo); } catch { /* keep original if removal unavailable */ }
      const pr: Product = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: f.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " "), price: "", photo, cutout, use: true };
      try { await persistProduct(pr); } catch { setStatus({ tone: "error", msg: `Could not save ${f.name} to the Product Library.` }); continue; }
      setProducts((xs) => [...xs, pr]);
      setSelectedIds((xs) => { const n = xs.length < 4 ? [...xs, pr.id] : xs; store.set("errand-selected-products", n); return n; });
      setStatus({ tone: "success", msg: `${pr.name} saved to your Product Library (original + background-removed cutout).` });
    }
  };
  const toggleSelected = (id: string) => setSelectedIds((xs) => { const next = xs.includes(id) ? xs.filter((x) => x !== id) : xs.length < 4 ? [...xs, id] : xs; store.set("errand-selected-products", next); return next; });
  const switchLbSize = async (fmt: string) => {
    if (!lightbox || fmt === lbFormat || lbBusy) return;
    const ad = lightbox.list[lightbox.idx]; if (!ad) return;
    setLbFormat(fmt); setLbBusy(true);
    try {
      const picked = products.filter((p) => (ad.productIds || []).includes(p.id));
      const r = await timedFetch("/api/ad", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ business: profile?.name, format: fmt, headline: ad.headline, brandColor: profile?.brandColors?.[0] || profile?.brand, brandColors: profile?.brandColors || [], products: await adProducts(picked), logoImage: profile?.logo, footerFields: profile ? footerFieldsFor(profile) : [], marketDay: profile?.extra?.["MarketDay"], marketTime: profile?.extra?.["MarketTime"], marketPlace: profile?.address, mode: ad.mode || adMode, promptOverride: ad.prompt, count: 1 }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Size switch failed (${r.status}).`);
      const updated: AdGen = { ...ad, img: await shrinkImage(j.images[0]), format: fmt, designScore: typeof j.designScores?.[0] === "number" ? j.designScores[0] : ad.designScore, cleanImg: j.cleanImages?.[0] ? await shrinkImage(j.cleanImages[0], 700) : ad.cleanImg };
      setLightbox((lb) => lb ? { ...lb, list: lb.list.map((a, k) => k === lb.idx ? updated : a) } : lb);
      if (lightbox.source === "gen") { const n = generatedAds.map((a, k) => k === lightbox.idx ? updated : a); setGeneratedAds(n); store.set(store.keys.ads, n); }
      else { const n = inboxAds.map((a, k) => k === lightbox.idx ? updated : a); setInboxAds(n); store.set("errand-ads-inbox", n); }
    } catch (e) { setStatus({ tone: "error", msg: e instanceof Error ? e.message : "Size switch failed." }); }
    finally { setLbBusy(false); }
  };
  const saveProfile = (p: BusinessProfile) => {
    setProfile(p);
    // A full-size logo data URL can blow the localStorage quota and silently drop the whole profile.
    if (!store.set(PROFILE_KEY, p)) {
      const { logo, ...rest } = p;
      if (logo && logo.length < 1_500_000) store.set("errand-logo-data", logo);
      store.set(PROFILE_KEY, logo && logo.length < 1_500_000 ? p : rest);
    }
    import("@/lib/supabase").then((m) => void m.mirrorProfileToSupabase(p)).catch(() => {});
  };

  const invalidateScreens = () => { void (async () => { try { const { idbClearScreens } = await import("@/lib/idb"); await idbClearScreens(); } catch { /* hash guard still applies */ } })(); };
  const resultEvent = (id: string, ok: boolean) => window.dispatchEvent(new CustomEvent("errand-action-result", { detail: { id, ok } }));

  const succeed = (id: string, msg: string) => { resultEvent(id, true); setStatus({ tone: "success", msg }); notify(msg); };

  async function runFill(answers: Record<string, string>) {
    const up = formUploadRef.current; const p0 = profile;
    if (!up || !p0) { fail("fill-uploaded-form", "Drop a PDF form in Permits & forms first — then tap Fill."); return; }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(answers)) if (v.trim()) clean[k] = v.trim();
    const p = Object.keys(clean).length ? { ...p0, extra: { ...(p0.extra || {}), ...clean } } : p0;
    if (Object.keys(clean).length) saveProfile(p);
    setStatus({ tone: "loading", msg: `Filling ${up.name} from your business details…` });
    const b64 = up.dataUrl.split(",")[1] || "";
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    let r: Awaited<ReturnType<typeof import("@/lib/pdf").fillPdfForm>>;
    try {
      r = await (await loadPdf()).fillPdfForm(p, bytes, up.name, clean);
    } catch (e) {
      console.error("[fill form]", e);
      fail("fill-uploaded-form", `Filling hit a snag — your answers are saved to your profile. Tap Fill it in again to retry.`);
      return;
    }
    const savedNote = Object.keys(clean).length ? ` ${Object.keys(clean).length} new detail${Object.keys(clean).length === 1 ? "" : "s"} saved to your business profile for next time.` : "";
    if (r.filled > 0) succeed("fill-uploaded-form", `Filled ${r.filled} field${r.filled === 1 ? "" : "s"} on ${up.name} from your business details — downloaded as ${r.fileName}.${savedNote} Check every value, then sign it yourself.`);
    else succeed("fill-uploaded-form", `I couldn't match labels on ${up.name} to your details automatically — the original PDF is downloaded unchanged as ${r.fileName}. The permit preview above shows every value to copy in.`);
  }
  async function startFill() {
    const up = formUploadRef.current; const p = profile;
    if (!up || !p) { fail("fill-uploaded-form", "Drop a PDF form in Permits & forms first — then tap Fill."); return; }
    setStatus({ tone: "loading", msg: `Reading ${up.name} to see what it needs…` });
    const b64 = up.dataUrl.split(",")[1] || "";
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    try {
      const a = await (await loadPdf()).analyzePdfForm(p, bytes);
      if (a.questions.length) {
        setFormAnswers({});
        setFormQuestions(a.questions);
        setStatus({ tone: "loading", msg: `This form needs ${a.questions.length} detail${a.questions.length === 1 ? "" : "s"} that aren't in your business profile yet — answer in the popup below.` });
        return;
      }
    } catch { /* analysis failed — fill with what we already have */ }
    await runFill({});
  }
  const fail = (id: string, msg: string, retry?: () => void) => { resultEvent(id, false); setStatus({ tone: "error", msg, retry }); };

  async function loadGoogle() {
    try {
      const [cal, mail] = await Promise.all([fetch("/api/google/calendar").then((r) => r.json()), fetch("/api/google/gmail").then((r) => r.json())]);
      if (cal.error && mail.error) throw new Error(cal.error || mail.error);
      setImported((prev) => {
        const next = { ...prev, events: cal.events?.length ? cal.events : prev.events, emails: mail.emails?.length ? mail.emails : prev.emails };
        store.set(store.keys.imported, next); return next;
      });
      setGoogleOn(true);
      setStatus({ tone: "success", msg: `Google connected — ${cal.events?.length || 0} upcoming events, ${mail.emails?.length || 0} important emails in the last 14 days.` });
      notify("Google Calendar & Gmail connected");
    } catch (e) { fail("connect-google", e instanceof Error ? e.message : "Google fetch failed."); }
  }

  const goAgent = (a: (typeof AGENTS)[number]) => { if (a.id === "ads") setAdsTab("create"); setActive(a.id); setThreadMode(false); setDone([]); store.set(store.keys.done, []); setShowDone(false); setStatus(null); void run(a.prompt, profile || undefined, undefined, undefined, undefined, { screenId: a.id }); };

  // ---- errand-action handler: every branch resolves loading -> success-on-screen or error+retry ----
  useEffect(() => {
    const handler = async (e: Event) => {
      const d = (e as CustomEvent<ErrandDetail>).detail;
      if (!d?.id || !profile) return;
      const id = d.id;
      try {
        if (id === "logo-pick") {
          let p = { ...profile };
          if (d.logoDataUrl) {
            prevLogoRef.current = profile.logo;
            setStatus({ tone: "loading", msg: "Removing the logo background (in your browser)…" });
            let transparent = d.logoDataUrl;
            let removed = false;
            try { const { removeBackground } = await import("@/lib/bgremove"); transparent = await removeBackground(d.logoDataUrl); removed = true; } catch { /* keep original if removal unavailable */ }
            // Verify transparency: corner pixels must have alpha 0, otherwise run removal once more and flag it.
            const cornersOk = async (u: string) => { try { const img = await new Promise<HTMLImageElement>((res2, rej2) => { const i = new Image(); i.onload = () => res2(i); i.onerror = rej2; i.src = u; }); const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height; const cx = cv.getContext("2d", { willReadFrequently: true }); if (!cx) return false; cx.drawImage(img, 0, 0); const px = (x: number, y: number) => cx.getImageData(x, y, 1, 1).data[3]; return px(0, 0) === 0 && px(img.width - 1, 0) === 0 && px(0, img.height - 1) === 0 && px(img.width - 1, img.height - 1) === 0; } catch { return false; } };
            let verified = await cornersOk(transparent);
            if (removed && !verified) { try { const { removeBackground } = await import("@/lib/bgremove"); transparent = await removeBackground(transparent); verified = await cornersOk(transparent); } catch { /* flagged below */ } }
            const transFlag = verified ? "" : " ⚠ Transparency could not be verified (corner alpha) — check the checkerboard preview.";
            const colors = await extractColors(transparent);
            p = { ...p, logo: transparent, brandColors: colors, brand: colors[0] || p.brand };
            const small = transparent.length < 1_500_000 ? transparent : undefined;
            if (small) store.set("errand-logo-data", small);
            setLogoPreview({ before: d.logoDataUrl, after: transparent });
            saveProfile(p);
            succeed(id, (removed ? `Transparent logo saved${colors.length ? ` — brand colours ${colors.join(", ")}` : ""}. Background removed; preview above — Undo available.` : `Logo saved to your profile.`) + transFlag);
            setTimeout(() => runLocal("Generate a logo for my business", p, extra, imported, optsFor()), 350);
          } else if (d.brand) { p = { ...p, brand: d.brand }; saveProfile(p); succeed(id, `Brand colour ${d.brand} saved.`); }
        } else if (id === "generate-logo-ai") {
          setStatus({ tone: "loading", msg: "Generating AI logos with Cloudflare (flux-1-schnell, 4 steps)…" });
          const r = await timedFetch("/api/logo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ business: profile.name, industry: profile.industry, style: "modern", color: profile.brandColors?.join(", ") || profile.brand }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || `Logo generation failed (${r.status}).`);
          if (typeof j.neuronsLeft === "number") setNeuronsLeft(j.neuronsLeft);
          window.dispatchEvent(new CustomEvent("errand-logos", { detail: { images: j.images, busy: false } }));
          succeed(id, `${(j.images || []).length} AI logos generated — pick one above; the SVG templates below still work.`);
        } else if (id === "missing-info" && d.fields) {
          const extra2 = { ...profile.extra, ...Object.fromEntries(Object.entries(d.fields).filter(([, v]) => v?.trim())) };
          saveProfile({ ...profile, extra: extra2 });
          succeed(id, "Saved to your profile — the form preview below now includes it. You stayed on this page.");
          setTimeout(() => runLocal(lastPrompt.current, { ...profile, extra: extra2 }, extra, imported, optsFor()), 350);
        } else if (id === "permit-status" && d.label && d.status) {
          const next = { ...permits, [d.label]: d.status }; setPermits(next); store.set(store.keys.permits, next);
          resultEvent(id, true);
          if (d.status === "done") succeed(id, `${d.label} marked done — saved.`);
          else setStatus({ tone: "success", msg: `${d.label}: ${d.status} — saved.` });
        } else if (id === "review-accept" && d.label) {
          const key = d.label.includes("Corner") ? "Corner Store cash slip" : "Neighbour payment";
          const next = [...new Set([...reviews, key])]; setReviews(next); store.set(store.keys.reviews, next); invalidateScreens();
          // book it: add matching ledger line for corner store
          let exNext = extra;
          if (key === "Corner Store cash slip") {
            const line: LedgerLine = { date: "4 Nov 2026", desc: "Corner Store cash slip", category: "Sales", amount: 86, dir: "in", conf: 100 };
            if (![...extra, ...SEED_LEDGER].some((l) => lineKey(l) === lineKey(line))) { exNext = [line, ...extra]; setExtra(exNext); store.set(store.keys.ledgerExtra, exNext); }
          }
          succeed(id, `Booked: ${d.label} — decision saved, other review cards untouched.`);
          setTimeout(() => runLocal("Show the books ledger and review lines", profile, exNext, imported, optsFor({ reviews: next })), 400);
        } else if (id === "review-recat" && d.label && d.fields?.category) {
          succeed(id, `Recategorised "${d.label}" to ${d.fields.category} — tap Accept to book it under ${d.fields.category}.`);
        } else if (id === "download-report") {
          const kind = (d.fields?.kind === "balance" || d.fields?.kind === "cashflow" ? d.fields.kind : "income") as "income" | "balance" | "cashflow";
          const now = new Date();
          const first = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
          const lastQ = new Date(now.getFullYear(), now.getMonth() + 1, 0);
          const last = `${lastQ.getFullYear()}-${String(lastQ.getMonth() + 1).padStart(2, "0")}-${String(lastQ.getDate()).padStart(2, "0")}`;
          const from = d.fields?.from || first, to = d.fields?.to || last;
          if (from > to) { succeed(id, "Pick a valid range — From must be on or before To."); return; }
          setStatus({ tone: "loading", msg: "Building branded PDF with your logo…" });
          const r = await (await loadPdf()).downloadReport(profile, extra, kind, from, to);
          succeed(id, `${kind === "income" ? "Income statement" : kind === "balance" ? "Balance sheet" : "Cash flow"} PDF downloaded for ${profile.name} (${from} to ${to}, ${r.lines} ledger lines).`);
        } else if (id === "download-statement") {
          setStatus({ tone: "loading", msg: "Building branded PDF…" });
          await (await loadPdf()).downloadStatement(profile, extra);
          succeed(id, `Income statement PDF downloaded for ${profile.name}.`);
        } else if (id === "fill-uploaded-form") {
          await startFill();
        } else if (id === "download-form") {
          setStatus({ tone: "loading", msg: "Filling the permit PDF (signature left blank)…" });
          await (await loadPdf()).downloadFilledForm(profile);
          succeed(id, "Filled permit PDF downloaded — signature field is blank for you to sign.");
        } else if (id === "export-csv") {
          const csv = ledgerCSV(profile, extra);
          const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
          const a = document.createElement("a"); a.href = url; a.download = "errand-ledger.csv"; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 3000);
          succeed(id, `Ledger CSV downloaded (${extra.length + 10} lines, recalculated from current data).`);
        } else if (id === "ad-copy") {
          const txt = d.fields?.caption || d.label || "";
          await navigator.clipboard.writeText(txt);
          succeed(id, "Full caption copied (headline + body). Paste into Instagram/Facebook.");
        } else if (id === "draft-order") {
          setStatus({ tone: "loading", msg: "Drafting purchase order PDF with your logo…" });
          const r = await (await loadPdf()).downloadPurchaseOrder(profile, d.label || "Bread flour");
          succeed(id, `Purchase order for ${r.item} × ${r.qty} downloaded. Attach the PDF in your mail app to send it.`);
        } else if (id === "generate-ads" || id === "run-weekly-now") {
          setAdError(null);
          const picked = selectedIds.length ? products.filter((x) => selectedIds.includes(x.id)) : products.filter((x) => x.use).slice(0, 4);
          const contactLine = [profile.ownerContact, profile.extra?.["Email"], profile.extra?.["Website"], profile.address].filter(Boolean).join(" · ");
          setStatus({ tone: "loading", msg: `Generating 4 ads (${adFormat}, ${adMode === "real" ? "Real product" : "AI restyle"}) with Cloudflare…` });
          const modeNow = (d.fields?.mode as string) || adMode;
          const r = await timedFetch("/api/ad", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ product: picked[0]?.name || productName || "Saturday bake", business: profile.name, goal: "market day", format: adFormat, offer: "", brandColors: profile.brandColors || [profile.brand], brandColor: profile.brandColors?.[0] || profile.brand, products: await adProducts(picked.slice(0, 4)), logoImage: profile.logo, contactLine, footerFields: footerFieldsFor(profile), marketDay: profile.extra?.["MarketDay"], marketTime: profile.extra?.["MarketTime"], marketPlace: profile.address, mode: modeNow, headline: d.fields?.headline }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || `Ad generation failed (${r.status}).`);
          if (typeof j.neuronsLeft === "number") setNeuronsLeft(j.neuronsLeft);
          const ads: AdGen[] = await Promise.all((j.images as string[]).map(async (img, i) => ({ img: await shrinkImage(img), cleanImg: j.cleanImages?.[i] ? await shrinkImage(j.cleanImages[i], 700) : undefined, headline: j.headlines?.[i] || "Market day", caption: j.captions?.[i] || "", prompt: j.prompts?.[i] || "", suggestedPrompt: j.prompts?.[i] || "", sugHeadline: j.headlines?.[i] || "", sugCaption: j.captions?.[i] || "", productName: j.productNames?.[i] || picked[i % Math.max(1, picked.length)]?.name || "", productIds: picked[i % Math.max(1, picked.length)] ? [picked[i % Math.max(1, picked.length)].id] : [], mode: modeNow, format: adFormat, designScore: typeof j.designScores?.[i] === "number" ? j.designScores[i] : undefined })));
          if (id === "run-weekly-now") { setInboxAds(ads); store.set("errand-ads-inbox", ads); succeed(id, `4 fresh ads landed in your Ads Inbox below — marked New. Nothing posts until you approve.`); }
          else { setGeneratedAds(ads); store.set(store.keys.ads, ads); succeed(id, `4 ads generated — see the gallery below this screen.`); }
        } else if (id === "regenerate-ad") {
          setAdError(null);
          const idx = Number(d.fields?.index ?? -1); const promptText = d.fields?.prompt || "";
          const target = generatedAds[idx]; if (!target || idx < 0) throw new Error("That ad no longer exists — regenerate the set.");
          setStatus({ tone: "loading", msg: `Regenerating ad ${idx + 1} from your prompt…` });
          const wantIds = (d.fields?.productIds || "").split(",").filter(Boolean);
          const picked = (wantIds.length ? products.filter((x) => wantIds.includes(x.id)) : target.productIds?.length ? products.filter((x) => target.productIds!.includes(x.id)) : products.filter((x) => selectedIds.includes(x.id))).slice(0, 4);
          const contactLine = [profile.ownerContact, profile.extra?.["Email"], profile.extra?.["Website"], profile.address].filter(Boolean).join(" · ");
          const modeNow = d.fields?.mode || target.mode || adMode;
          const r = await timedFetch("/api/ad", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ product: picked[0]?.name || productName || "Saturday bake", business: profile.name, goal: "market day", format: d.fields?.format || target.format || adFormat, headline: d.fields?.headline || target.headline, brandColors: profile.brandColors || [profile.brand], brandColor: profile.brandColors?.[0] || profile.brand, products: await adProducts(picked), logoImage: profile.logo, contactLine, footerFields: footerFieldsFor(profile), marketDay: profile.extra?.["MarketDay"], marketTime: profile.extra?.["MarketTime"], marketPlace: profile.address, mode: modeNow, promptOverride: promptText, count: 1 }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || `Regeneration failed (${r.status}).`);
          const shrunk = await shrinkImage(j.images[0]);
          const cleanShrunk = j.cleanImages?.[0] ? await shrinkImage(j.cleanImages[0], 700) : target.cleanImg;
          const next = generatedAds.map((a, i2) => i2 === idx ? { ...a, img: shrunk, cleanImg: cleanShrunk, prompt: promptText, mode: modeNow, designScore: typeof j.designScores?.[0] === "number" ? j.designScores[0] : a.designScore, productIds: picked.map((p) => p.id), productName: picked[0]?.name || a.productName } : a);
          setGeneratedAds(next); store.set(store.keys.ads, next);
          succeed(id, `Ad ${idx + 1} regenerated from your prompt.`);
        } else if (id === "connect-google") {
          succeed(id, "Google APIs are intentionally off (free-only stack). Use Import calendar .ics / import .eml in the sidebar — same screens, no account needed.");
        } else if (id === "document-upload" && d.fileName) {
          const ups = [{ name: d.fileName, preview: d.dataUrl && d.dataUrl.startsWith("data:image") ? d.dataUrl : undefined }, ...uploads].slice(0, 8);
          setUploads(ups); store.set(store.keys.uploads, ups.map((u) => ({ name: u.name, preview: u.preview && u.preview.length < 400000 ? u.preview : undefined })));
          setStatus({ tone: "loading", msg: `Reading ${d.fileName}…` });
          if (d.dataUrl && d.dataUrl.startsWith("data:application/pdf")) {
            const fu = { name: d.fileName, dataUrl: d.dataUrl };
            setFormUpload(fu); formUploadRef.current = fu;
            if (d.dataUrl.length < 3_000_000) store.set("errand-form-upload", fu);
            succeed(id, `Form saved: ${d.fileName}. Tap "Fill my dropped form from my profile" — or just say "fill it in" — and I'll write your profile details onto it (signature stays blank).`);
          } else if (d.dataUrl && d.dataUrl.startsWith("data:image")) {
            if (/product/i.test(d.label || "") || active === "ads") { setProductPhoto(d.dataUrl); store.set(store.keys.productPhoto, d.dataUrl.length < 1_500_000 ? d.dataUrl : ""); setProductName(d.fileName.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ")); succeed(id, `Product photo saved with preview: ${d.fileName}. Tap "Generate 4 ads with AI" to use it.`); }
            else {
              const r = await timedFetch("/api/parse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataUrl: d.dataUrl }) });
              const j = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(j.error || `Parsing failed (${r.status}). CSV import still works.`);
              const lines: LedgerLine[] = (j.lines || []).map((l: LedgerLine) => ({ ...l, amount: Math.abs(Number(l.amount)) }));
              if (!lines.length) throw new Error("No lines could be read from that image. Try a clearer, straight-on photo.");
              setPendingLines(lines);
              succeed(id, `${lines.length} lines read from ${d.fileName} — check the preview table below, then tap Confirm to post to the ledger.`);
            }
          } else if (d.content) {
            await handleTextUpload(d.fileName, d.content);
          } else succeed(id, `Filed: ${d.fileName} (preview saved).`);
        } else if (id.startsWith("goto-")) {
          const target = AGENTS.find((a) => a.id === id.replace("goto-", ""));
          if (target) { if (target.id === "ads") setAdsTab("create"); setActive(target.id); setThreadMode(false); setDone([]); store.set(store.keys.done, []); setShowDone(false); setStatus(null); resultEvent(id, true); void run(target.prompt, profile || undefined, undefined, undefined, undefined, { screenId: target.id }); }
        } else { resultEvent(id, true); }
      } catch (err) {
        window.dispatchEvent(new CustomEvent("errand-logos", { detail: { busy: false } }));
        const rawMsg = err instanceof Error ? err.message : "Something failed.";
        const msg = friendlyAiError(rawMsg);
        if (isQuotaError(rawMsg) && id === "generate-logo-ai") {
          window.dispatchEvent(new CustomEvent("errand-logos", { detail: { images: ["/demo/logo-1.png", "/demo/logo-2.png"], busy: false } }));
          succeed(id, `${QUOTA_MSG} Showing saved logo options.`);
          return;
        }
        if (isQuotaError(rawMsg) && (id === "generate-ads" || id === "run-weekly-now") && profile.name.includes("Golden Crust")) {
          setGeneratedAds(DEMO_ADS); store.set(store.keys.ads, DEMO_ADS); setAdError(QUOTA_MSG);
          succeed(id, `${QUOTA_MSG} (Saved designs shown below.)`);
          return;
        }
        if (id === "generate-ads" || id === "run-weekly-now" || id === "regenerate-ad") setAdError(msg);
        fail(id, msg, () => window.dispatchEvent(new CustomEvent("errand-action", { detail: d })));
      }
    };
    const doneHandler = (e: Event) => notify((e as CustomEvent<string>).detail);
    window.addEventListener("errand-action", handler);
    window.addEventListener("daylight-done", doneHandler);
    return () => { window.removeEventListener("errand-action", handler); window.removeEventListener("daylight-done", doneHandler); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, extra, imported, permits, reviews, active, productPhoto, productName, googleOn, uploads, optsFor, products, adFormat, generatedAds, inboxAds]);

  async function handleTextUpload(fileName: string, content: string) {
    if (/\.csv$/i.test(fileName) || /amount|date/.test(content.split("\n")[0].toLowerCase())) {
      const txns = parseBankCSV(content);
      if (!txns.length) throw new Error("No amounts found in that CSV. Check the header row has an amount column.");
      const lines: LedgerLine[] = txns.map((t) => ({ date: t.date || "Imported", desc: t.desc, category: categoryFor(t.desc, t.amount >= 0 ? "in" : "out"), amount: Math.abs(t.amount), dir: t.amount >= 0 ? "in" : "out", conf: 88 }));
      const seen = new Set([...extra, ...lines].map(lineKey));
      const fresh = lines.filter((l, i, arr) => [...extra, ...SEED_LEDGER].every((x) => lineKey(x) !== lineKey(l)) && arr.findIndex((y) => lineKey(y) === lineKey(l)) === i);
      void seen;
      const next = [...fresh, ...extra]; setExtra(next); store.set(store.keys.ledgerExtra, next);
      setImported((prev) => { const n = { ...prev, txns }; store.set(store.keys.imported, n); return n; });
      succeed("document-upload", `${fresh.length} new lines posted (dates and signs kept, ${lines.length - fresh.length} duplicates skipped) — totals recalculated below.`);
      runLocal("Show the books ledger and review lines", profile!, next, { ...imported, txns }, optsFor());
    } else if (/BEGIN:VEVENT/i.test(content) || /\.ics$/i.test(fileName)) {
      const events = parseICS(content);
      setImported((prev) => { const n = { ...prev, events }; store.set(store.keys.imported, n); return n; });
      succeed("document-upload", `${events.length} calendar events added — open Calendar to see them.`);
      runLocal("Show my calendar week and market day", profile!, extra, { ...imported, events }, optsFor());
    } else if (/from:/i.test(content) && /subject:/i.test(content)) {
      const emails = parseEmails(content);
      setImported((prev) => { const n = { ...prev, emails }; store.set(store.keys.imported, n); return n; });
      succeed("document-upload", `${emails.length} important emails filed — see Overview.`);
      runLocal("What needs me today?", profile!, extra, { ...imported, emails }, optsFor());
    } else {
      succeed("document-upload", `Filed ${fileName}. Drop a CSV statement, .ics calendar, .eml inbox, or a slip photo and I'll parse it.`);
    }
  }

  const onImportFile = async (kind: "txns" | "events", file: File) => {
    setStatus({ tone: "loading", msg: `Reading ${file.name}…` });
    try { await handleTextUpload(file.name, await file.text()); }
    catch (e) { setStatus({ tone: "error", msg: e instanceof Error ? e.message : "Import failed.", retry: () => void onImportFile(kind, file) }); }
  };

  const confirmPending = () => {
    const seen = new Set([...extra, ...SEED_LEDGER].map(lineKey));
    const fresh = pendingLines.filter((l) => !seen.has(lineKey(l)));
    const next = [...fresh, ...extra]; setExtra(next); store.set(store.keys.ledgerExtra, next);
    setPendingLines([]);
    succeed("document-upload", `${fresh.length} lines posted to the ledger (${pendingLines.length - fresh.length} duplicates skipped). Totals updated.`);
    runLocal("Show the books ledger and review lines", profile!, next, imported, optsFor());
  };

  const buildRegistration = async () => {
    if (!/^https?:\/\//.test(regUrl)) { setStatus({ tone: "error", msg: "Paste a full registry URL starting with https:// (e.g. the CIPC eServices page)." }); return; }
    const phases = ["1/4 Fetching the registry page…", "2/4 Reading the page for registration steps…", "3/4 Preparing your steps from your profile…", "4/4 Saving steps…"];
    setStatus({ tone: "loading", msg: phases[0] });
    let phaseIdx = 0;
    const phaseTimer = setInterval(() => { phaseIdx = Math.min(phases.length - 1, phaseIdx + 1); setStatus({ tone: "loading", msg: phases[phaseIdx] }); }, 2500);
    const ctrl = new AbortController(); const cap = setTimeout(() => ctrl.abort(), 10000);
    try {
      const r = await fetch("/api/register", { method: "POST", headers: { "content-type": "application/json" }, signal: ctrl.signal, body: JSON.stringify({ url: regUrl, profile }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Fetch failed (${r.status}).`);
      setRegSteps(j.steps); store.set(store.keys.regSteps, j.steps);
      succeed("register", `Steps built from ${regUrl}${j.cached ? " (cached)" : ""} — pre-filled from your profile. You submit/pay on the official site.`);
      runLocal("Guide me through company registration", profile!, extra, imported, optsFor({ regSteps: j.steps }));
    } catch (e) {
      const timedOut = e instanceof DOMException && e.name === "AbortError";
      if (regSteps.length) { succeed("register", "Registry took too long — showing your saved steps."); runLocal("Guide me through company registration", profile!, extra, imported, optsFor({ regSteps })); }
      else setStatus({ tone: "error", msg: timedOut ? "Registry took over 10s — tap Build again; prepared steps will show meanwhile." : e instanceof Error ? e.message : "Could not build steps.", retry: () => void buildRegistration() });
      if (!timedOut && regSteps.length) { /* cached shown above */ }
      else if (!timedOut && !regSteps.length) { runLocal("Guide me through company registration", profile!, extra, imported, optsFor()); }
    } finally { clearTimeout(cap); clearInterval(phaseTimer); }
  };

  const resetProfile = () => {
    if (!confirm("Reset everything? Profile, ledger imports, logo, ads and uploads in this browser will be cleared.")) return;
    Object.values(store.keys).forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem(PROFILE_KEY); localStorage.removeItem("errand-logo-data");
    setProfile(null); setDraft(emptyProfile); setExtra([]); setImported({ events: [], txns: [], emails: [] });
    setReviews([]); setPermits({}); setGeneratedAds([]); setUploads([]); setProductPhoto(""); setRegSteps([]); setDone([]);
  };

  /* ---------------- onboarding ---------------- */
  if (!hydrated) return <div style={{ minHeight: "100vh", background: "#f5f5f5", display: "grid", placeItems: "center", color: "#737373", fontFamily: "system-ui" }}>Loading Errand…</div>;
  if (!profile) {
    const field = (label: string, key: keyof BusinessProfile, span?: number) => (
      <label key={key} style={{ fontSize: 12.5, fontWeight: 650, color: "#525252", gridColumn: span ? "span 2" : undefined }}>{label}
        <input value={String(draft[key] ?? "")} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
          style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 5, border: "1px solid #e5e5e5", borderRadius: 12, padding: "11px 13px", fontSize: 14.5, background: "#fff", color: "#171717" }} />
      </label>
    );
    return (
      <div style={{ minHeight: "100vh", background: "#f5f5f5", fontFamily: "ui-sans-system,-apple-system,'Segoe UI',sans-serif", color: "#171717" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: "48px 24px 80px" }}>
          <div className="dl-in" style={{ fontSize: 12, letterSpacing: ".16em", fontWeight: 850, color: "#737373" }}>ERRAND · YOUR BUSINESS, HANDLED</div>
          <h1 className="dl-in" style={{ fontSize: "clamp(32px,5vw,52px)", letterSpacing: "-.03em", lineHeight: 1.05, fontWeight: 850, margin: "14px 0 10px" }}>Tell us about your business.<br />Agents take it from here.</h1>
          <p className="dl-in" style={{ color: "#737373", fontSize: 16, lineHeight: 1.55, marginBottom: 26 }}>Typed once, used everywhere: books, statements, ads, permits and forms all read this profile. Nothing is typed twice.</p>
          <div className="dl-in" style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 24, padding: "26px 26px 30px", boxShadow: "0 24px 60px rgba(0,0,0,.07)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {field("Business name", "name")} {field("Trading name", "tradingName")}
              {field("Industry", "industry")} {field("Currency (e.g. R)", "currency")}
              {field("Description", "description", 2)} {field("Address", "address", 2)}
              {field("Owner name", "ownerName")} {field("Owner ID number", "ownerId")}
              {field("Owner contact", "ownerContact")} {field("Financial year end", "yearEnd")}
              {field("Registration number", "regNo")} {field("Tax number", "taxNo")}
              {field("VAT number", "vatNo")} {field("Bank details", "bank")}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 24 }}>
              <button disabled={!draft.name.trim()} onClick={() => saveProfile(draft.name.trim() ? draft : { ...draft, name: "My business" })}
                style={{ display: "inline-flex", alignItems: "center", gap: 8, border: 0, borderRadius: 999, padding: "13px 24px", fontWeight: 800, fontSize: 15, cursor: draft.name.trim() ? "pointer" : "default", background: draft.name.trim() ? "#171717" : "#d4d4d4", color: "#fff" }}>
                Create profile <ArrowRight size={16} />
              </button>
              <button onClick={() => { saveProfile(DEMO_PROFILE); setProducts((xs) => xs.length ? xs : DEMO_PRODUCTS); setSelectedIds(DEMO_PRODUCTS.map((p) => p.id)); store.set("errand-selected-products", DEMO_PRODUCTS.map((p) => p.id)); }} style={{ border: "1px solid #171717", background: "#fff", borderRadius: 999, padding: "13px 24px", fontWeight: 750, fontSize: 15, cursor: "pointer", color: "#171717" }}>
                Use demo business — Golden Crust Bakes
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- app shell ---------------- */
  return (
    <div className={demoFlag ? "demo-mode" : undefined} style={{ minHeight: "100vh", background: "#f5f5f5", fontFamily: "ui-sans-system,-apple-system,'Segoe UI',sans-serif", color: "#171717" }}>
      <div className="errand-shell" style={{ display: "flex", minHeight: "100vh", maxWidth: 1240, margin: "0 auto" }}>
        <style>{`.demo-mode .dev-label{display:none !important} @media (max-width:820px){ .errand-shell{flex-direction:column} .errand-side{position:fixed;bottom:0;left:0;right:0;z-index:60;width:100% !important;flex-direction:row !important;overflow-x:auto;background:#fff;border-right:0 !important;border-top:1px solid #e5e5e5;padding:8px 10px !important;align-items:center} .errand-side .brand-block{display:none !important} .errand-side .side-label{display:none} .errand-side .side-profile,.errand-side .side-foot{display:none !important} .errand-side button{white-space:nowrap} .errand-main{padding-bottom:104px !important} }`}</style>
        <aside className="dl-in errand-side" style={{ width: 248, flex: "0 0 auto", padding: "26px 16px", borderRight: "1px solid #e5e5e5", display: "flex", flexDirection: "column", gap: 4 }}>
          <div className="brand-block" style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px 4px" }}>
            {profile.logo ? <img src={profile.logo} alt="Business logo" style={{ width: 34, height: 34, borderRadius: 10, objectFit: "cover", border: "1px solid #e5e5e5" }} /> :
            <span style={{ width: 34, height: 34, borderRadius: 10, background: profile.brand || "#171717", color: "#fff", display: "grid", placeItems: "center", fontWeight: 900, fontSize: 14 }}>{profile.name.split(/\s+/).slice(0, 2).map((s) => s[0]).join("")}</span>}
            <span><b style={{ fontSize: 17, letterSpacing: "-.02em" }}>Errand</b><span style={{ display: "block", fontSize: 11.5, color: "#737373" }}>Your business, handled.</span></span>
          </div>
          <div className="side-profile" style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 14, padding: "11px 13px", margin: "10px 0 14px" }}>
            <b style={{ fontSize: 13.5 }}>{profile.name}</b>
            <span style={{ display: "block", fontSize: 12, color: "#737373", marginTop: 2 }}>{profile.industry}</span>
            {profile.brandColors?.length ? <span style={{ display: "flex", gap: 5, marginTop: 8 }}>{profile.brandColors.map((c) => <span key={c} title={c} style={{ width: 16, height: 16, borderRadius: 5, background: c, border: "1px solid #e5e5e5" }} />)}</span> : null}
          </div>
          {AGENTS.map((a) => (
            <button key={a.id} aria-label={a.label} onClick={() => goAgent(a)} style={{ display: "flex", alignItems: "center", gap: 11, textAlign: "left", border: 0, borderRadius: 12, padding: "10px 12px", fontSize: 14, whiteSpace: "nowrap", fontWeight: active === a.id ? 800 : 600, cursor: "pointer", background: active === a.id ? "#171717" : "transparent", color: active === a.id ? "#fff" : "#404040" }}>
              <span style={{ display: "grid", placeItems: "center", color: active === a.id ? "#fff" : "#737373" }}>{a.icon}</span><span className="side-label">{a.label}</span>
            </button>
          ))}
          <button aria-label="Product Library" onClick={() => { setActive("library"); setAdsTab("library"); setThreadMode(false); setProgram(""); setStatus(null); setDone([]); store.set(store.keys.done, []); setShowDone(false); }} style={{ display: "flex", alignItems: "center", gap: 11, textAlign: "left", border: 0, borderRadius: 12, padding: "10px 12px", fontSize: 14, whiteSpace: "nowrap", fontWeight: active === "library" ? 800 : 600, cursor: "pointer", background: active === "library" ? "#171717" : "transparent", color: active === "library" ? "#fff" : "#404040" }}>
            <span style={{ display: "grid", placeItems: "center", color: active === "library" ? "#fff" : "#737373" }}><ImageIcon size={17} /></span><span className="side-label">Product Library</span>
          </button>
          <div className="side-foot" style={{ marginTop: "auto" }}>
            <div style={{ display: "grid", gap: 8 }}>
              <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "9px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                Import bank CSV
                <input type="file" accept=".csv,text/csv" aria-label="Import bank CSV" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImportFile("txns", f); e.target.value = ""; }} />
              </label>
              <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "9px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                Import calendar .ics
                <input type="file" accept=".ics,text/calendar" aria-label="Import calendar ICS" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImportFile("events", f); e.target.value = ""; }} />
              </label>
              <button onClick={resetProfile} aria-label="Reset profile" style={{ border: 0, background: "transparent", color: "#a3a3a3", fontSize: 12.5, fontWeight: 650, cursor: "pointer", padding: 6 }}>Reset profile</button>
            </div>
          </div>
        </aside>

        <main className="errand-main" style={{ flex: 1, minWidth: 0, padding: "26px 28px 40px" }}>
          <form onSubmit={(e) => { e.preventDefault(); if (input.trim()) void run(input, undefined, undefined, undefined, undefined, { inThread: true }); }} className="dl-in" style={{ display: "flex", alignItems: "center", gap: 6, background: "#fff", border: "1px solid #e5e5e5", borderRadius: 999, padding: 6, boxShadow: "0 14px 36px rgba(0,0,0,.07)" }}>
            <span style={{ paddingLeft: 12, color: "#737373", display: "grid", placeItems: "center" }}><Sparkles size={17} /></span>
            <input ref={undefined} value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Ask anything — try “make an ad for Saturday” or “show the budget”…`} style={{ flex: 1, border: 0, outline: "none", background: "transparent", padding: "9px 6px", fontSize: 15, minWidth: 0 }} />
            <button type="submit" aria-label="Ask" aria-busy={streaming} style={{ display: "flex", alignItems: "center", gap: 7, border: 0, borderRadius: 999, padding: "11px 20px", fontWeight: 800, fontSize: 14.5, cursor: "pointer", background: "#171717", color: "#fff", flex: "0 0 auto" }}>
              Ask <ArrowRight size={16} />
            </button>
          </form>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
            <button aria-label="Refresh screen" onClick={() => { const a = AGENTS.find((x) => x.id === active); if (a) void run(a.prompt, profile || undefined, undefined, undefined, undefined, { screenId: a.id, force: true }); }} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "6px 14px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>↻ Refresh</button>
          </div>


          {status && (
            <div role="status" style={{ display: "flex", gap: 10, alignItems: "center", background: status.tone === "error" ? "#fef2f2" : status.tone === "success" ? "#f0fdf4" : "#fff", border: `1px solid ${status.tone === "error" ? "#fecaca" : status.tone === "success" ? "#bbf7d0" : "#e5e5e5"}`, color: status.tone === "error" ? "#991b1b" : "#171717", borderRadius: 14, padding: "11px 15px", marginTop: 12, fontSize: 13.5, fontWeight: 600 }}>
              {status.tone === "loading" ? <RefreshCw size={15} className="dl-spin" /> : status.tone === "error" ? <AlertTriangle size={15} /> : <Check size={15} />}
              <span style={{ flex: 1 }}>{status.msg}</span>
              {status.tone === "error" && status.retry && <button onClick={status.retry} aria-label="Retry last action" style={{ display: "inline-flex", alignItems: "center", gap: 6, border: "1px solid #991b1b", background: "#fff", color: "#991b1b", borderRadius: 999, padding: "6px 13px", fontWeight: 800, fontSize: 12.5, cursor: "pointer" }}><RefreshCw size={13} /> Retry</button>}
              <button onClick={() => setStatus(null)} aria-label="Dismiss" style={{ border: 0, background: "transparent", color: "#a3a3a3", cursor: "pointer", fontWeight: 800 }}>×</button>
            </div>
          )}

          {active === "profile" && profile?.logo && (
            <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "14px 18px", marginBottom: 14, display: "flex", gap: 14, alignItems: "center" }}>
              <img src={profile.logo} alt="Saved business logo with transparent background" style={{ width: 84, height: 84, objectFit: "contain", border: "1px solid #e5e5e5", borderRadius: 12, background: "repeating-conic-gradient(#d9d9d9 0% 25%, #fff 0% 50%) 0 0/16px 16px" }} />
              <div><b style={{ fontSize: 14 }}>Your saved logo</b><div style={{ fontSize: 12.5, color: "#737373", marginTop: 3 }}>Shown on a checkerboard — transparency shows through. This exact transparent PNG is used on every ad.</div></div>
            </div>
          )}

          {active === "profile" && profile && (() => { const pf = profileForm || { name: profile.name, phone: profile.ownerContact || "", email: profile.extra?.["Email"] || "", address: profile.address || "", website: profile.extra?.["Website"] || "", instagram: profile.extra?.["Instagram"] || "", marketDay: profile.extra?.["MarketDay"] || "Saturday", marketTime: profile.extra?.["MarketTime"] || "08:00" }; const inp: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600 }; return (
            <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "16px 18px", marginBottom: 14 }}>
              <b style={{ fontSize: 15 }}>Business details</b>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10, marginTop: 12 }}>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Business name<input aria-label="Profile business name" value={pf.name} onChange={(e) => setProfileForm({ ...pf, name: e.target.value })} style={inp} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Phone<input aria-label="Profile phone" value={pf.phone} onChange={(e) => setProfileForm({ ...pf, phone: e.target.value })} style={inp} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Email<input aria-label="Profile email" value={pf.email} onChange={(e) => setProfileForm({ ...pf, email: e.target.value })} style={inp} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Address / area<input aria-label="Profile address" value={pf.address} onChange={(e) => setProfileForm({ ...pf, address: e.target.value })} style={inp} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Website<input aria-label="Profile website" value={pf.website} onChange={(e) => setProfileForm({ ...pf, website: e.target.value })} style={inp} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Instagram<input aria-label="Profile instagram" placeholder="@yourbusiness" value={pf.instagram} onChange={(e) => setProfileForm({ ...pf, instagram: e.target.value })} style={inp} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Market day<input aria-label="Profile market day" value={pf.marketDay} onChange={(e) => setProfileForm({ ...pf, marketDay: e.target.value })} style={inp} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Market time<input aria-label="Profile market time" value={pf.marketTime} onChange={(e) => setProfileForm({ ...pf, marketTime: e.target.value })} style={inp} /></label>
              </div>
              <button aria-label="Save profile details" onClick={() => { const updated: BusinessProfile = { ...profile, name: pf.name, ownerContact: pf.phone, address: pf.address, extra: { ...profile.extra, Email: pf.email, Website: pf.website, Instagram: pf.instagram, MarketDay: pf.marketDay, MarketTime: pf.marketTime } }; saveProfile(updated); setProfileForm(null); setStatus({ tone: "success", msg: `Profile saved for ${updated.name}. Ads, footers and forms now read these details.` }); notify(`Profile saved: ${updated.name}`); }} style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "10px 20px", fontSize: 13.5, fontWeight: 800, cursor: "pointer", marginTop: 12 }}>Save profile</button>
              {Object.entries(profile.extra || {}).filter(([k]) => !["Email", "Website", "Instagram", "MarketDay", "MarketTime"].includes(k)).length > 0 && (
                <div style={{ marginTop: 14, borderTop: "1px solid #e5e5e5", paddingTop: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".08em", color: "#737373", marginBottom: 4 }}>SAVED FROM FORMS — REUSED AUTOMATICALLY</div>
                  {Object.entries(profile.extra || {}).filter(([k]) => !["Email", "Website", "Instagram", "MarketDay", "MarketTime"].includes(k)).map(([k, v]) => (
                    <div key={k} style={{ fontSize: 12.5, color: "#404040", padding: "3px 0" }}><b>{k.replace(/-/g, " ")}:</b> {v}</div>
                  ))}
                </div>
              )}
            </div> ); })()}

          {active === "stock" && profile && (
            <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "16px 18px", marginBottom: 14 }}>
              <b style={{ fontSize: 15 }}>Add stock item</b>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "end" }}>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Name<input aria-label="Stock item name" value={stockForm.name} onChange={(e) => setStockForm({ ...stockForm, name: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600, minWidth: 160 }} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Unit<input aria-label="Stock item unit" placeholder="e.g. 500g blocks" value={stockForm.unit} onChange={(e) => setStockForm({ ...stockForm, unit: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600, width: 130 }} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Par level<input aria-label="Stock par level" type="number" value={stockForm.par} onChange={(e) => setStockForm({ ...stockForm, par: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600, width: 90 }} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>On hand<input aria-label="Stock on hand" type="number" value={stockForm.qty} onChange={(e) => setStockForm({ ...stockForm, qty: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600, width: 90 }} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Cost (R)<input aria-label="Stock cost" type="number" value={stockForm.cost} onChange={(e) => setStockForm({ ...stockForm, cost: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600, width: 100 }} /></label>
                <button aria-label="Add stock item" onClick={() => { if (!stockForm.name.trim()) { setStatus({ tone: "error", msg: "Give the stock item a name first." }); return; } const item = { name: stockForm.unit.trim() && !stockForm.name.includes(stockForm.unit.trim()) ? `${stockForm.name.trim()} (${stockForm.unit.trim()})` : stockForm.name.trim(), qty: Math.max(0, Number(stockForm.qty) || 0), par: Math.max(0, Number(stockForm.par) || 0), unit: Math.max(0, Number(stockForm.cost) || 0) }; const next = [...userStock, item]; setUserStock(next); store.set("errand-stock-user", next); invalidateScreens(); setStockForm({ name: "", unit: "", par: "5", qty: "0", cost: "" }); setStatus({ tone: "success", msg: `${item.name} added — Restock to par updated above.` }); runLocal("Low stock levels and reorder", profile, extra, imported, optsFor({ stockItems: next })); }} style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "10px 18px", fontSize: 13.5, fontWeight: 800, cursor: "pointer" }}>Add item</button>
              </div>
            </div>
          )}

          {active === "calendar" && profile && (
            <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "16px 18px", marginBottom: 14 }}>
              <b style={{ fontSize: 15 }}>Add event</b>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "end" }}>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Title<input aria-label="Event title" value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600, minWidth: 170 }} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Date<input aria-label="Event date" type="date" min="2025-01-01" max="2030-12-31" value={eventForm.date} onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600 }} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Time<input aria-label="Event time" type="time" value={eventForm.time} onChange={(e) => setEventForm({ ...eventForm, time: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600 }} /></label>
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "#525252" }}>Notes<input aria-label="Event notes" value={eventForm.notes} onChange={(e) => setEventForm({ ...eventForm, notes: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 600, minWidth: 140 }} /></label>
                <button aria-label="Add event" onClick={() => { if (!eventForm.title.trim() || !eventForm.date) { setStatus({ tone: "error", msg: "Give the event a title and a date." }); return; } const yr = Number(eventForm.date.slice(0, 4)); if (!yr || yr < 2025 || yr > 2030 || Number.isNaN(Date.parse(eventForm.date))) { setStatus({ tone: "error", msg: "Choose a date with a year between 2025 and 2030 (use the calendar picker)." }); return; } const d = new Date(`${eventForm.date}T${eventForm.time || "09:00"}`); const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]; const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]; const when = `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]} · ${eventForm.time || "09:00"}`; const ev = { title: eventForm.title.trim(), when, notes: eventForm.notes.trim() || undefined }; const next = [...userEvents, ev]; setUserEvents(next); store.set("errand-events-user", next); setEventForm({ title: "", date: "", time: "09:00", notes: "" }); setStatus({ tone: "success", msg: `Event added: ${ev.title} — ${when}. Saved on this device.` }); runLocal("Show my calendar week and market day", profile, extra, imported, optsFor({ userEvents: next })); }} style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "10px 18px", fontSize: 13.5, fontWeight: 800, cursor: "pointer" }}>Add event</button>
              </div>
            </div>
          )}

          {active === "registration" && (
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <input value={regUrl} onChange={(e) => setRegUrl(e.target.value)} placeholder="Paste registry link — https://…" aria-label="Registry link" style={{ flex: 1, minWidth: 220, border: "1px solid #e5e5e5", borderRadius: 999, padding: "11px 16px", fontSize: 14, background: "#fff" }} />
              <button onClick={() => void buildRegistration()} aria-label="Build steps from link" style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "11px 20px", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>Build steps from link</button>
            </div>
          )}

          <div className="dl-in dev-label" style={{ display: "flex", justifyContent: "flex-end", margin: "16px 2px 8px" }}>
            <button onClick={() => setShowDone(!showDone)} aria-label="Toggle activity log" style={{ border: 0, background: "transparent", fontSize: 13, fontWeight: 750, color: "#171717", cursor: "pointer" }}>
              <Check size={14} style={{ verticalAlign: "-2px" }} /> Done · {done.length} {showDone ? "▾" : "▸"}
            </button>
          </div>
          {showDone && (
            <div style={{ background: "#171717", color: "#fafafa", borderRadius: 16, padding: "13px 17px", marginBottom: 12 }}>
              {done.length === 0 ? <span style={{ fontSize: 13.5, opacity: .7 }}>Nothing yet — items appear here only after the result is on screen.</span> :
                done.map((d) => <div key={d.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "3px 0" }}><span>✓ {d.text}</span><span style={{ opacity: .5 }}>{d.time}</span></div>)}
            </div>
          )}

          {formUpload && (
            <div style={{ border: "1px solid #171717", borderRadius: 14, padding: "12px 16px", margin: "10px 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13.5 }}><b>Form ready to fill:</b> {formUpload.name}</span>
              <button onClick={() => void startFill().catch(() => {})} style={{ border: "1px solid #171717", background: "#171717", borderRadius: 999, padding: "9px 18px", fontWeight: 750, fontSize: 13.5, cursor: "pointer", color: "#fff" }}>Fill it in</button>
            </div>
          )}
          {formQuestions && (
            <div role="dialog" aria-modal="true" aria-label="Details this form needs" style={{ position: "fixed", inset: 0, background: "rgba(23,23,23,.55)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 80, padding: 12, boxSizing: "border-box" }}>
              <div style={{ background: "#fff", color: "#171717", borderRadius: 18, padding: 20, width: "100%", maxWidth: 560, maxHeight: "88vh", overflowY: "auto", boxSizing: "border-box" }}>
                <div style={{ fontSize: 17, fontWeight: 800 }}>This form needs a few details</div>
                <p style={{ fontSize: 13, color: "#525252", margin: "6px 0 14px", lineHeight: 1.5 }}>Answer what you can — each answer is saved to your business details in Profile and reused on every future form. Leave blank anything you'd rather write in by hand.</p>
                <div style={{ display: "grid", gap: 12 }}>
                  {formQuestions.map((q) => (
                    <label key={q.key} style={{ fontSize: 12.5, fontWeight: 700, color: "#404040", display: "block" }}>
                      {q.label}
                      {q.multiline
                        ? <textarea aria-label={q.label} value={formAnswers[q.key] || ""} onChange={(e) => setFormAnswers((a) => ({ ...a, [q.key]: e.target.value }))} rows={3} placeholder="Type here…" style={{ ...qInp, resize: "vertical" }} />
                        : <input aria-label={q.label} value={formAnswers[q.key] || ""} onChange={(e) => setFormAnswers((a) => ({ ...a, [q.key]: e.target.value }))} placeholder="Type here…" style={qInp} />}
                    </label>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18 }}>
                  <button onClick={() => { setFormQuestions(null); void runFill(formAnswers).catch(() => {}); }} style={{ border: "1px solid #171717", background: "#171717", borderRadius: 999, padding: "10px 20px", fontWeight: 750, fontSize: 13.5, cursor: "pointer", color: "#fff" }}>Save details &amp; fill the form</button>
                  <button onClick={() => { setFormQuestions(null); void runFill({}).catch(() => {}); }} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "10px 20px", fontWeight: 750, fontSize: 13.5, cursor: "pointer", color: "#171717" }}>Skip — fill what I have</button>
                </div>
              </div>
            </div>
          )}
          {uploads.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              {uploads.map((u, i) => (
                <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#fff", border: "1px solid #e5e5e5", borderRadius: 999, padding: "5px 12px 5px 6px", fontSize: 12.5, fontWeight: 650 }}>
                  {u.preview ? <img src={u.preview} alt={u.name} style={{ width: 26, height: 26, borderRadius: "50%", objectFit: "cover" }} /> : null}{u.name}
                </span>
              ))}
            </div>
          )}

          {logoPreview && (
            <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "14px 18px", marginBottom: 14, display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
              <div><div style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".08em", color: "#737373" }}>BEFORE</div><img src={logoPreview.before} alt="Logo before background removal" style={{ width: 84, height: 84, objectFit: "contain", border: "1px solid #e5e5e5", borderRadius: 12, marginTop: 6 }} /></div>
              <div><div style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".08em", color: "#737373" }}>AFTER — TRANSPARENT</div><img src={logoPreview.after} alt="Transparent logo" style={{ width: 84, height: 84, objectFit: "contain", border: "1px solid #e5e5e5", borderRadius: 12, marginTop: 6, background: "repeating-conic-gradient(#f0f0f0 0% 25%, #fff 0% 50%) 0 0/16px 16px" }} /></div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => { if (profile) { const restored = { ...profile, logo: prevLogoRef.current }; prevLogoRef.current = undefined; saveProfile(restored); setLogoPreview(null); setStatus({ tone: "success", msg: "Previous logo restored." }); } }} aria-label="Undo logo change" style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "8px 15px", fontWeight: 750, fontSize: 13, cursor: "pointer" }}>Undo</button>
                <button onClick={() => setLogoPreview(null)} aria-label="Dismiss logo preview" style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "8px 15px", fontWeight: 750, fontSize: 13, cursor: "pointer" }}>Keep it</button>
              </div>
            </div>
          )}

          {(active === "ads" || active === "library") && (
            <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "16px 18px", marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button aria-label="Create ads tab" onClick={() => { setAdsTab("create"); setActive("ads"); }} style={{ border: "1px solid #171717", background: adsTab === "create" ? "#171717" : "#fff", color: adsTab === "create" ? "#fff" : "#171717", borderRadius: 999, padding: "8px 15px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Create ads</button>
                  <button aria-label="Product Library tab" onClick={() => setAdsTab("library")} style={{ border: "1px solid #171717", background: adsTab === "library" ? "#171717" : "#fff", color: adsTab === "library" ? "#fff" : "#171717", borderRadius: 999, padding: "8px 15px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Product Library</button>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <select aria-label="Ad format" value={adFormat} onChange={(e) => setAdFormat(e.target.value)} style={{ border: "1px solid #e5e5e5", borderRadius: 999, padding: "8px 12px", fontSize: 13, fontWeight: 700, background: "#fff" }}>
                    <option value="square">Post 1080×1080</option><option value="story">Story 1080×1920</option><option value="banner">Banner 1200×628</option>
                  </select>
                  <span style={{ display: "inline-flex", border: "1px solid #e5e5e5", borderRadius: 999, overflow: "hidden" }}>
                    <button aria-label="Real product mode" onClick={() => setAdMode("real")} style={{ border: 0, background: adMode === "real" ? "#171717" : "#fff", color: adMode === "real" ? "#fff" : "#404040", padding: "8px 13px", fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}>Real product</button>
                    <button aria-label="AI restyle mode" onClick={() => setAdMode("restyle")} style={{ border: 0, background: adMode === "restyle" ? "#171717" : "#fff", color: adMode === "restyle" ? "#fff" : "#404040", padding: "8px 13px", fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}>AI restyle</button>
                  </span>
                </div>
              </div>
              <div style={{ fontSize: 12.5, color: "#737373", marginTop: 8 }}>AI images left today: {neuronsLeft == null ? "—" : Math.floor(neuronsLeft)} · {adMode === "real" ? "Real product: we generate only the background scene, then place your actual cut-out product photo on it — your real product is guaranteed in every ad." : "AI restyle: your product photo is sent to the image model as a reference and restyled into the scene (multipart input_image_0, under 512px)."}</div>

              {adsTab === "library" ? (
                <div style={{ marginTop: 14 }}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <button type="button" aria-label="Add photos" onClick={() => addPhotosRef.current?.click()} style={{ border: "1px solid #171717", background: "#171717", color: "#fff", borderRadius: 999, padding: "8px 15px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Add photos</button>
                    <input ref={addPhotosRef} type="file" accept="image/*" multiple aria-label="Add product photos" style={{ display: "none" }} onChange={(e) => { void addProductFiles([...(e.target.files || [])]); e.target.value = ""; }} />
                    <button type="button" aria-label="Take photo" onClick={() => takePhotoRef.current?.click()} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "8px 15px", fontSize: 13, fontWeight: 750, cursor: "pointer" }}>Take photo</button>
                    <input ref={takePhotoRef} type="file" accept="image/*" capture="environment" aria-label="Take product photo" style={{ display: "none" }} onChange={(e) => { void addProductFiles([...(e.target.files || [])]); e.target.value = ""; }} />
                    <span style={{ fontSize: 12.5, color: "#737373" }}>Background is removed on upload — original and cutout are both kept, saved in this browser (IndexedDB).</span>
                  </div>
                  <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void addProductFiles([...e.dataTransfer.files]); }} style={{ border: "1.5px dashed #d4d4d4", borderRadius: 14, padding: products.length ? 10 : "18px 14px", marginTop: 12, textAlign: "center", color: "#737373", fontSize: 13 }}>
                    {products.length === 0 ? "Drop product photos here, or use Add photos / Take photo above." : (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, textAlign: "left" }}>
                        {products.map((pr) => (
                          <div key={pr.id} style={{ border: "1px solid #e5e5e5", borderRadius: 14, padding: 10 }}>
                            <img src={pr.cutout || pr.photo} alt={pr.name} style={{ width: "100%", height: 110, objectFit: "contain", borderRadius: 10, background: "repeating-conic-gradient(#f0f0f0 0% 25%, #fff 0% 50%) 0 0/16px 16px" }} />
                            <div style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
                              <img src={pr.photo} alt="" style={{ width: 30, height: 30, borderRadius: 6, objectFit: "cover" }} /><span style={{ fontSize: 11, color: "#737373" }}>original · cutout above</span>
                            </div>
                            <input aria-label="Product name" value={pr.name} disabled={editProdId !== pr.id} onChange={(e) => setProducts((xs) => xs.map((x) => x.id === pr.id ? { ...x, name: e.target.value } : x))} style={{ width: "100%", boxSizing: "border-box", marginTop: 8, border: "1px solid #e5e5e5", borderRadius: 9, padding: "7px 10px", fontSize: 13, fontWeight: 700 }} />
                            <input aria-label="Product price" placeholder="Price e.g. 65" value={pr.price} disabled={editProdId !== pr.id} onChange={(e) => setProducts((xs) => xs.map((x) => x.id === pr.id ? { ...x, price: e.target.value } : x))} style={{ width: "100%", boxSizing: "border-box", marginTop: 6, border: "1px solid #e5e5e5", borderRadius: 9, padding: "7px 10px", fontSize: 13 }} />
                            <input aria-label="Product unit" placeholder="Unit e.g. each, per loaf, per dozen" value={pr.unit || ""} disabled={editProdId !== pr.id} onChange={(e) => setProducts((xs) => xs.map((x) => x.id === pr.id ? { ...x, unit: e.target.value } : x))} style={{ width: "100%", boxSizing: "border-box", marginTop: 6, border: "1px solid #e5e5e5", borderRadius: 9, padding: "7px 10px", fontSize: 13 }} />
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, flexWrap: "wrap", gap: 6 }}>
                              <label style={{ fontSize: 12.5, fontWeight: 700, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={selectedIds.includes(pr.id)} onChange={() => toggleSelected(pr.id)} /> Use in ads</label>
                              {editProdId === pr.id ? (
                                <button aria-label={`Save ${pr.name}`} onClick={async () => { await persistProduct(products.find((x) => x.id === pr.id) || pr); setEditProdId(null); setStatus({ tone: "success", msg: `${pr.name} saved.` }); }} style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Save</button>
                              ) : (
                                <button aria-label={`Edit ${pr.name}`} onClick={() => setEditProdId(pr.id)} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Edit</button>
                              )}
                              <button aria-label={`Delete ${pr.name}`} onClick={async () => { const { idbDeleteProduct } = await import("@/lib/idb"); await idbDeleteProduct(pr.id); setProducts((xs) => xs.filter((x) => x.id !== pr.id)); setSelectedIds((xs) => { const n = xs.filter((x) => x !== pr.id); store.set("errand-selected-products", n); return n; }); setStatus({ tone: "success", msg: `${pr.name} deleted from the Product Library.` }); }} style={{ border: 0, background: "transparent", color: "#991b1b", fontWeight: 800, cursor: "pointer", fontSize: 12.5 }}>Delete</button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{ marginTop: 14 }}>
                  <b style={{ fontSize: 14 }}>Use these products</b>
                  {products.length === 0 ? (
                    <div style={{ fontSize: 13, color: "#737373", marginTop: 8 }}>No library photos yet — open the <button onClick={() => setAdsTab("library")} style={{ border: 0, background: "transparent", color: "#171717", fontWeight: 800, cursor: "pointer", padding: 0, fontSize: 13 }}>Product Library</button> tab to add your real product photos first.</div>
                  ) : (
                    <>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                        {products.map((pr) => (
                          <label key={pr.id} style={{ display: "inline-flex", alignItems: "center", gap: 7, border: selectedIds.includes(pr.id) ? "2px solid #171717" : "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "4px 12px 4px 4px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>
                            <input type="checkbox" checked={selectedIds.includes(pr.id)} onChange={() => toggleSelected(pr.id)} aria-label={`Use ${pr.name} in ads`} />
                            <img src={pr.cutout || pr.photo} alt={pr.name} style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "contain", background: "repeating-conic-gradient(#f0f0f0 0% 25%, #fff 0% 50%) 0 0/8px 8px" }} />
                            {pr.name}{pr.price ? ` · ${pr.price}` : ""}
                          </label>
                        ))}
                      </div>
                      <div style={{ fontSize: 12.5, color: "#737373", marginTop: 6 }}>{selectedIds.length} of 4 max selected · {selectedIds.length ? products.filter((p) => selectedIds.includes(p.id)).map((p) => p.name).join(", ") : "none picked — tick photos above (or they auto-pick when you generate)."}</div>
                    </>
                  )}

                  {adError && (
                    <div role="alert" style={{ marginTop: 12, border: "1px solid #fecaca", background: "#fef2f2", borderRadius: 14, padding: "12px 14px", display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                      <span style={{ fontSize: 13, color: "#991b1b", fontWeight: 700 }}>{adError}</span>
                      {isQuotaError(adError) ? (
                        <button aria-label="Show saved designs" onClick={() => { setGeneratedAds(DEMO_ADS); store.set(store.keys.ads, DEMO_ADS); setAdError(null); setStatus({ tone: "success", msg: "Saved designs — tap any ad to enlarge or Edit it." }); }} style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "8px 16px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Show saved designs</button>
                      ) : (
                        <button aria-label="Retry ad generation" onClick={() => window.dispatchEvent(new CustomEvent("errand-action", { detail: { id: "generate-ads" } }))} style={{ border: 0, background: "#991b1b", color: "#fff", borderRadius: 999, padding: "8px 16px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Retry</button>
                      )}
                    </div>
                  )}

                  <div style={{ borderTop: "1px solid #f0f0f0", marginTop: 16, paddingTop: 14 }}>
                    <label style={{ display: "flex", gap: 9, alignItems: "center", fontWeight: 800, fontSize: 14 }}><input type="checkbox" checked={weekly.enabled} onChange={async (e) => { const w = { ...weekly, enabled: e.target.checked }; setWeekly(w); store.set("errand-weekly", w); await fetch("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(w) }).catch(() => {}); setStatus({ tone: "success", msg: w.enabled ? `Weekly ads on — every ${w.day} at ${w.time}. They land in the Ads Inbox; nothing posts itself.` : "Weekly ads off." }); }} /> New ads every week</label>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, alignItems: "center" }}>
                      <select aria-label="Weekly ads day" value={weekly.day} onChange={(e) => { const w = { ...weekly, day: e.target.value }; setWeekly(w); store.set("errand-weekly", w); void fetch("/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(w) }).catch(() => {}); }} style={{ border: "1px solid #e5e5e5", borderRadius: 999, padding: "8px 12px", fontSize: 13, fontWeight: 700, background: "#fff" }}>{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => <option key={d}>{d}</option>)}</select>
                      <input type="time" aria-label="Weekly ads time" value={weekly.time} onChange={(e) => { const w = { ...weekly, time: e.target.value }; setWeekly(w); store.set("errand-weekly", w); }} style={{ border: "1px solid #e5e5e5", borderRadius: 999, padding: "8px 12px", fontSize: 13, fontWeight: 700 }} />
                      <button onClick={() => window.dispatchEvent(new CustomEvent("errand-action", { detail: { id: "run-weekly-now" } }))} aria-label="Run weekly ads now" style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "9px 16px", fontWeight: 800, fontSize: 13, cursor: "pointer" }}>Run now</button>
                    </div>
                    {inboxAds.length > 0 && (
                      <div style={{ marginTop: 14 }}>
                        <b style={{ fontSize: 14 }}>Ads Inbox — New</b>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12, marginTop: 10 }}>
                          {inboxAds.map((ad, i) => (
                            <div key={i} style={{ border: "1px solid #e5e5e5", borderRadius: 14, overflow: "hidden" }}>
                              <img src={ad.img} alt={ad.headline} onClick={() => { setLightbox({ list: inboxAds, idx: i, source: "inbox" }); setLbFormat(ad.format || "square"); setLbScale(1); }} style={{ width: "100%", height: 170, objectFit: "cover", display: "block", cursor: "zoom-in" }} />
                              <div style={{ padding: "10px 12px" }}>
                                <b style={{ fontSize: 13 }}>{ad.headline}</b>
                                {ad.productName ? <div style={{ fontSize: 11.5, color: "#737373", marginTop: 3 }}>Photo: {ad.productName}</div> : null}
                                <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                                  <button aria-label={`Approve ad ${i + 1}`} onClick={() => { const approved = [ad, ...generatedAds]; setGeneratedAds(approved); store.set(store.keys.ads, approved); const rest = inboxAds.filter((_, j) => j !== i); setInboxAds(rest); store.set("errand-ads-inbox", rest); notify(`Approved: ${ad.headline}`); }} style={{ border: "1px solid #171717", background: "#171717", color: "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 12.5, fontWeight: 750, cursor: "pointer" }}>Approve</button>
                                  <button aria-label={`Delete inbox ad ${i + 1}`} onClick={() => { const rest = inboxAds.filter((_, j) => j !== i); setInboxAds(rest); store.set("errand-ads-inbox", rest); setStatus({ tone: "success", msg: "Inbox ad deleted." }); }} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "6px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Delete</button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {pendingLines.length > 0 && (
            <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "16px 18px", marginBottom: 14 }}>
              <b style={{ fontSize: 15 }}>Read from your upload — confirm before posting</b>
              <div style={{ overflowX: "auto", marginTop: 10 }}>
                <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
                  <thead><tr>{["Date", "Description", "Category", "Direction", "Amount", "Conf"].map((h) => <th key={h} style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #e5e5e5", color: "#737373" }}>{h}</th>)}</tr></thead>
                  <tbody>{pendingLines.map((l, i) => <tr key={i}>{[l.date, l.desc, l.category, l.dir, formatMoney(l.amount, profile.currency), `${l.conf}%`].map((c, j) => <td key={j} style={{ padding: "6px 8px", borderBottom: "1px solid #f5f5f5" }}>{c}</td>)}</tr>)}</tbody>
                </table>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <button onClick={confirmPending} style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "10px 20px", fontWeight: 800, fontSize: 13.5, cursor: "pointer" }}>Confirm — post to ledger</button>
                <button onClick={() => setPendingLines([])} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "10px 18px", fontWeight: 700, fontSize: 13.5, cursor: "pointer" }}>Discard</button>
              </div>
            </div>
          )}

          <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 26, padding: "28px 28px 32px", boxShadow: "0 20px 50px rgba(0,0,0,.06)", minHeight: 420 }}>
            {threadMode ? (
              <div aria-label="Chat thread" style={{ display: "grid", gap: 14 }}>
                {thread.length === 0 && <div style={{ color: "#737373", fontSize: 13.5 }}>Ask anything above — answers and cards appear here in the thread, and your place on the dashboard is kept.</div>}
                {thread.map((m, i) => m.role === "user" ? (
                  <div key={i} style={{ justifySelf: "end", background: "#171717", color: "#fff", borderRadius: "18px 18px 4px 18px", padding: "10px 15px", fontSize: 14, fontWeight: 650, maxWidth: "85%" }}>{m.text}</div>
                ) : (
                  <div key={i} style={{ justifySelf: "stretch" }}>
                    <Renderer response={m.program || null} library={library} isStreaming={streaming && i === thread.length - 1}
                      onAction={(e) => { const p2 = (e as unknown as { params?: { text?: string } }).params; if (p2?.text) notify(p2.text); }} />
                  </div>
                ))}
                {streaming && <div style={{ fontSize: 12.5, color: "#737373", fontWeight: 700 }}>● agent working — screen building…</div>}
              </div>
            ) : (
              <>
                <Renderer response={program || null} library={library} isStreaming={streaming}
                  onAction={(e) => { const p = (e as unknown as { params?: { text?: string } }).params; if (p?.text) notify(p.text); }} />
                {streaming && <div style={{ marginTop: 14, fontSize: 12.5, color: "#737373", fontWeight: 700 }}>● agent working — screen building…</div>}
              </>
            )}
          </div>

          {generatedAds.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <b style={{ fontSize: 16 }}>AI ads — history</b>
                <button onClick={() => window.dispatchEvent(new CustomEvent("errand-action", { detail: { id: "generate-ads" } }))} aria-label="Regenerate ads" style={{ border: "1px solid #171717", background: "#fff", borderRadius: 999, padding: "8px 15px", fontWeight: 750, fontSize: 13, cursor: "pointer" }}>Regenerate</button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 14 }}>
                {generatedAds.map((ad, i) => (
                  <div key={i} style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, overflow: "hidden" }}>
                    <img src={ad.img} alt={ad.headline} onClick={() => { setLightbox({ list: generatedAds, idx: i, source: "gen" }); setLbFormat(ad.format || adFormat); setLbScale(1); }} style={{ width: "100%", height: 220, objectFit: "cover", display: "block", cursor: "zoom-in" }} />
                    <div style={{ padding: "13px 15px" }}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                        {ad.productName ? <span style={{ fontSize: 11.5, fontWeight: 700, background: "#f0f0f0", borderRadius: 999, padding: "3px 10px" }}>Photo: {ad.productName}</span> : <span style={{ fontSize: 11.5, fontWeight: 700, background: "#fef3c7", borderRadius: 999, padding: "3px 10px" }}>No library photo used</span>}
                        <span style={{ fontSize: 11.5, fontWeight: 700, background: "#f0f0f0", borderRadius: 999, padding: "3px 10px" }}>{ad.mode === "restyle" ? "AI restyle" : "Real product"} · {ad.format || adFormat}</span>
                        {typeof ad.designScore === "number" && <span aria-label={`Design score for ad ${i + 1}`} style={{ fontSize: 11.5, fontWeight: 800, background: ad.designScore >= 80 ? "#dcfce7" : "#fee2e2", color: ad.designScore >= 80 ? "#166534" : "#991b1b", borderRadius: 999, padding: "3px 10px" }}>Design {ad.designScore}/100</span>}
                      </div>
                      <input aria-label={`Headline for ad ${i + 1}`} value={ad.headline} onChange={(e) => setGeneratedAds((xs) => xs.map((x, j) => j === i ? { ...x, headline: e.target.value } : x))} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontWeight: 750, fontSize: 14 }} />
                      <textarea aria-label={`Caption for ad ${i + 1}`} value={ad.caption} rows={3} onChange={(e) => setGeneratedAds((xs) => xs.map((x, j) => j === i ? { ...x, caption: e.target.value } : x))} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontSize: 13, marginTop: 8, fontFamily: "inherit" }} />
                      <textarea aria-label={`Image prompt for ad ${i + 1}`} defaultValue={ad.prompt || ""} key={ad.prompt || ""} rows={3} id={`ad-prompt-${i}`} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontSize: 12, marginTop: 8, fontFamily: "inherit" }} />
                      <div style={{ display: "flex", gap: 7, marginTop: 9, flexWrap: "wrap" }}>
                        <button onClick={() => { const el = document.getElementById(`ad-prompt-${i}`) as HTMLTextAreaElement | null; window.dispatchEvent(new CustomEvent("errand-action", { detail: { id: "regenerate-ad", fields: { index: String(i), prompt: el?.value || ad.prompt || "" } } })); }} aria-label={`Regenerate ad ${i + 1} from prompt`} style={{ border: "1px solid #171717", background: "#fff", borderRadius: 999, padding: "7px 13px", fontSize: 12.5, fontWeight: 750, cursor: "pointer" }}>Regenerate from my prompt</button>
                        <button onClick={() => { const el = document.getElementById(`ad-prompt-${i}`) as HTMLTextAreaElement | null; if (el) el.value = ad.suggestedPrompt || ""; setStatus({ tone: "success", msg: "Prompt reset to the suggested version — hit Regenerate to use it." }); }} aria-label={`Reset prompt for ad ${i + 1}`} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "7px 13px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Reset to suggested</button>
                      </div>
                      <div style={{ display: "flex", gap: 7, marginTop: 9, flexWrap: "wrap" }}>
                        <button aria-label={`Edit ad ${i + 1}`} onClick={() => { if (editingIdx === i) { setEditingIdx(null); } else { setEditingIdx(i); setEditDraft({ headline: ad.headline, caption: ad.caption, hashtags: ad.hashtags || "", cta: ad.cta || "", prompt: ad.prompt || "", mode: ad.mode || adMode, productIds: ad.productIds?.length ? ad.productIds : selectedIds }); } }} style={{ border: "1px solid #171717", background: "#fff", borderRadius: 999, padding: "7px 13px", fontSize: 12.5, fontWeight: 750, cursor: "pointer" }}>Edit</button>
                        <a href={ad.img} download={`errand-ad-${i + 1}.png`} style={{ border: "1px solid #171717", background: "#171717", color: "#fff", borderRadius: 999, padding: "7px 13px", fontSize: 12.5, fontWeight: 750, textDecoration: "none" }}>Download PNG</a>
                        <button onClick={async () => { try { await navigator.clipboard.writeText(`${ad.headline}\n\n${ad.caption}${ad.cta ? `\n${ad.cta}` : ""}${ad.hashtags ? `\n${ad.hashtags}` : ""}`); notify(`Caption copied: ${ad.headline}`); setStatus({ tone: "success", msg: `Caption copied for "${ad.headline}".` }); } catch { setStatus({ tone: "error", msg: "Clipboard blocked by the browser — select the caption text and copy manually." }); } }} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "7px 13px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Copy full caption</button>
                      </div>
                      {editingIdx === i && editDraft && (
                        <div style={{ borderTop: "1px solid #f0f0f0", marginTop: 12, paddingTop: 12, display: "grid", gap: 8 }}>
                          <b style={{ fontSize: 13 }}>Edit variation {i + 1}</b>
                          <input aria-label={`Edit headline for ad ${i + 1}`} value={editDraft.headline} onChange={(e) => setEditDraft({ ...editDraft, headline: e.target.value })} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontSize: 14, fontWeight: 750 }} />
                          <textarea aria-label={`Edit caption for ad ${i + 1}`} value={editDraft.caption} rows={3} onChange={(e) => setEditDraft({ ...editDraft, caption: e.target.value })} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontSize: 13, fontFamily: "inherit" }} />
                          <input aria-label={`Hashtags for ad ${i + 1}`} placeholder="Hashtags e.g. #marketday #fresh" value={editDraft.hashtags} onChange={(e) => setEditDraft({ ...editDraft, hashtags: e.target.value })} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontSize: 13 }} />
                          <input aria-label={`Call to action for ad ${i + 1}`} placeholder="Call to action e.g. Order by Friday noon" value={editDraft.cta} onChange={(e) => setEditDraft({ ...editDraft, cta: e.target.value })} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontSize: 13 }} />
                          <div>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#737373", marginBottom: 5 }}>Product photo(s) — max 4</div>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              {products.map((pr) => (
                                <label key={pr.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, border: "1px solid #e5e5e5", borderRadius: 999, padding: "3px 10px 3px 4px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                                  <input type="checkbox" aria-label={`Editor use ${pr.name}`} checked={editDraft.productIds.includes(pr.id)} onChange={() => setEditDraft((d0) => d0 ? { ...d0, productIds: d0.productIds.includes(pr.id) ? d0.productIds.filter((x) => x !== pr.id) : d0.productIds.length < 4 ? [...d0.productIds, pr.id] : d0.productIds } : d0)} />
                                  <img src={pr.cutout || pr.photo} alt="" style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "contain" }} />{pr.name}
                                </label>
                              ))}
                              {products.length === 0 && <span style={{ fontSize: 12.5, color: "#737373" }}>No library photos yet.</span>}
                            </div>
                          </div>
                          <select aria-label={`Mode for ad ${i + 1}`} value={editDraft.mode} onChange={(e) => setEditDraft({ ...editDraft, mode: e.target.value })} style={{ border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontSize: 13, fontWeight: 700, background: "#fff", width: "100%" }}>
                            <option value="real">Real product</option><option value="restyle">AI restyle</option>
                          </select>
                          <textarea aria-label={`Edit prompt for ad ${i + 1}`} value={editDraft.prompt} rows={4} onChange={(e) => setEditDraft({ ...editDraft, prompt: e.target.value })} style={{ width: "100%", boxSizing: "border-box", border: "1px solid #e5e5e5", borderRadius: 10, padding: "8px 11px", fontSize: 12, fontFamily: "inherit" }} />
                          <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                            <button aria-label={`Save text only for ad ${i + 1}`} onClick={async () => {
                              if (!ad.cleanImg) { const next0 = generatedAds.map((a, k) => k === i ? { ...a, headline: editDraft.headline, caption: editDraft.caption, hashtags: editDraft.hashtags, cta: editDraft.cta, productIds: editDraft.productIds, mode: editDraft.mode } : a); setGeneratedAds(next0); store.set(store.keys.ads, next0); setEditingIdx(null); setStatus({ tone: "success", msg: `Ad ${i + 1} text saved (this ad has no clean base to re-composite — image unchanged).` }); return; }
                              setStatus({ tone: "loading", msg: "Re-compositing text (no new image generated)…" });
                              try {
                                const picked = products.filter((p) => editDraft.productIds.includes(p.id));
                                const r = await timedFetch("/api/ad", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ recompositeOnly: true, baseImage: await toDataUrl(ad.cleanImg), headline: editDraft.headline, format: ad.format || adFormat, business: profile?.name, brandColor: profile?.brandColors?.[0] || profile?.brand, products: await adProducts(picked), logoImage: profile?.logo, footerFields: profile ? footerFieldsFor(profile) : [], marketDay: profile?.extra?.["MarketDay"], marketTime: profile?.extra?.["MarketTime"], marketPlace: profile?.address, mode: editDraft.mode, promptOverride: editDraft.prompt, count: 1 }) });
                                const j = await r.json().catch(() => ({}));
                                if (!r.ok) throw new Error(j.error || `Re-composite failed (${r.status}).`);
                                const newImg = await shrinkImage(j.images[0]);
                                const next = generatedAds.map((a, k) => k === i ? { ...a, img: newImg, headline: editDraft.headline, caption: editDraft.caption, hashtags: editDraft.hashtags, cta: editDraft.cta, productIds: editDraft.productIds, productName: picked[0]?.name || a.productName, mode: editDraft.mode } : a);
                                setGeneratedAds(next); store.set(store.keys.ads, next); setEditingIdx(null);
                                setStatus({ tone: "success", msg: `Ad ${i + 1} text updated — re-composited instantly, no new image generated.` });
                              } catch (e) { setStatus({ tone: "error", msg: e instanceof Error ? e.message : "Re-composite failed." }); }
                            }} style={{ border: 0, background: "#171717", color: "#fff", borderRadius: 999, padding: "8px 14px", fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}>Save text only</button>
                            <button aria-label={`Regenerate image for ad ${i + 1}`} onClick={() => { const next = generatedAds.map((a, k) => k === i ? { ...a, headline: editDraft.headline, caption: editDraft.caption, hashtags: editDraft.hashtags, cta: editDraft.cta } : a); setGeneratedAds(next); store.set(store.keys.ads, next); window.dispatchEvent(new CustomEvent("errand-action", { detail: { id: "regenerate-ad", fields: { index: String(i), prompt: editDraft.prompt, mode: editDraft.mode, productIds: editDraft.productIds.join(","), headline: editDraft.headline } } })); }} style={{ border: "1px solid #171717", background: "#fff", borderRadius: 999, padding: "8px 14px", fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}>Regenerate image</button>
                            <button aria-label={`Reset ad ${i + 1} to suggested`} onClick={() => setEditDraft({ headline: ad.sugHeadline || ad.headline, caption: ad.sugCaption || ad.caption, hashtags: "", cta: "", prompt: ad.suggestedPrompt || ad.prompt || "", mode: ad.mode || "real", productIds: ad.productIds || [] })} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "8px 14px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Reset to suggested</button>
                          </div>
                        </div>
                      )}

                    </div>
                  </div>
                ))}
              </div>
              <button onClick={() => { store.set(store.keys.ads, generatedAds); setStatus({ tone: "success", msg: "Edited ads saved to history." }); }} style={{ marginTop: 10, border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "8px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>Save edits</button>
            </div>
          )}

        </main>
      </div>
      {lightbox && (
        <div aria-label="Ad lightbox" onClick={() => setLightbox(null)} style={{ position: "fixed", inset: 0, background: "rgba(10,10,10,0.92)", zIndex: 60, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 16 }} onTouchStart={(e) => { if (e.touches.length === 2) lbPinch.current = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }} onTouchMove={(e) => { if (e.touches.length === 2 && lbPinch.current > 0) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); setLbScale(Math.min(4, Math.max(1, d / lbPinch.current))); } }}>
          <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
            {([["square", "Post"], ["story", "Story"], ["banner", "Banner"]] as const).map(([fmt, label]) => (
              <button key={fmt} aria-label={`Lightbox size ${label}`} onClick={() => void switchLbSize(fmt)} style={{ border: lbFormat === fmt ? "2px solid #fff" : "1px solid #666", background: lbFormat === fmt ? "#fff" : "transparent", color: lbFormat === fmt ? "#111" : "#fff", borderRadius: 999, padding: "8px 16px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>{label}</button>
            ))}
            <a href={lightbox.list[lightbox.idx]?.img} download="errand-ad.png" aria-label="Download ad" onClick={(e) => e.stopPropagation()} style={{ border: "1px solid #666", color: "#fff", borderRadius: 999, padding: "8px 16px", fontSize: 13, fontWeight: 800, textDecoration: "none" }}>Download</a>
            <button aria-label="Close lightbox" onClick={() => setLightbox(null)} style={{ border: "1px solid #666", background: "transparent", color: "#fff", borderRadius: 999, padding: "8px 16px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Close</button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, maxWidth: "100%" }} onClick={(e) => e.stopPropagation()}>
            <button aria-label="Previous ad" onClick={() => { setLightbox((lb) => lb ? { ...lb, idx: (lb.idx - 1 + lb.list.length) % lb.list.length } : lb); setLbScale(1); }} style={{ border: "1px solid #666", background: "transparent", color: "#fff", borderRadius: "50%", width: 44, height: 44, fontSize: 20, cursor: "pointer", flexShrink: 0 }}>‹</button>
            <div style={{ overflow: "auto", maxWidth: "82vw", maxHeight: "74vh", textAlign: "center" }}>
              {lbBusy ? <div style={{ color: "#fff", fontSize: 14, padding: 40 }}>Re-laying out at this size…</div> : (
                <img src={lightbox.list[lightbox.idx]?.img} alt={lightbox.list[lightbox.idx]?.headline || "Ad"} onClick={() => setLbScale((s) => (s === 1 ? 2 : 1))} style={{ maxWidth: "100%", maxHeight: "74vh", objectFit: "contain", transform: `scale(${lbScale})`, cursor: "zoom-in", borderRadius: 12 }} />
              )}
            </div>
            <button aria-label="Next ad" onClick={() => { setLightbox((lb) => lb ? { ...lb, idx: (lb.idx + 1) % lb.list.length } : lb); setLbScale(1); }} style={{ border: "1px solid #666", background: "transparent", color: "#fff", borderRadius: "50%", width: 44, height: 44, fontSize: 20, cursor: "pointer", flexShrink: 0 }}>›</button>
          </div>
          <div style={{ color: "#ccc", fontSize: 13, marginTop: 10, textAlign: "center" }}>{lightbox.idx + 1} / {lightbox.list.length} · {lightbox.list[lightbox.idx]?.headline}{lightbox.list[lightbox.idx]?.productName ? ` · Photo: ${lightbox.list[lightbox.idx]?.productName}` : ""} · pinch or click image to zoom · Esc closes</div>
        </div>
      )}
      <style>{`.dl-spin{animation:dlspin 1s linear infinite}@keyframes dlspin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
