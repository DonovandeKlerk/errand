"use client";
import React, { useState } from "react";
import { createLibrary, defineAction, defineComponent } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { Croissant, CakeSlice, Coffee, Sandwich, Check, Plus, Minus, Upload, Download, Sparkles } from "lucide-react";

export interface ErrandActionDetail { id: string; label?: string; brand?: string; fileName?: string; fields?: Record<string, string>; logoDataUrl?: string; dataUrl?: string; content?: string; status?: string; style?: string }
function fire(detail: ErrandActionDetail) {
  try { window.dispatchEvent(new CustomEvent("errand-action", { detail })); } catch {}
}
function notifyDone(text: string) { try { window.dispatchEvent(new CustomEvent("daylight-done", { detail: text })); } catch {} }

/* ---------------- leaves ---------------- */

const Stat = defineComponent({
  name: "Stat", description: "One headline number: label, preformatted value, supporting line.",
  props: z.object({ label: z.string(), value: z.string(), sub: z.string() }),
  component: ({ props }) => (
    <div style={{ background: "#fff", color: "#171717", border: "1px solid #e5e5e5", borderTop: "4px solid #171717", borderRadius: 16, padding: "16px 18px" }}>
      <div style={{ fontSize: 11, letterSpacing: ".13em", textTransform: "uppercase", color: "#737373", fontWeight: 800 }}>{props.label}</div>
      <div style={{ fontSize: 30, fontWeight: 850, margin: "5px 0 3px", letterSpacing: "-.02em" }}>{props.value}</div>
      <div style={{ fontSize: 13, color: "#525252" }}>{props.sub}</div>
    </div>
  ),
});

const ActionButton = defineComponent({
  name: "ActionButton", description: "Primary action button. actionId is a stable id the host handles (e.g. download-statement, download-form, draft-order).",
  props: z.object({ label: z.string(), actionId: z.string(), primary: z.boolean() }),
  component: ({ props }) => {
    const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
    React.useEffect(() => {
      const h = (e: Event) => { const d = (e as CustomEvent<{ id: string; ok: boolean }>).detail; if (d?.id === props.actionId) setState(d.ok ? "done" : "error"); };
      window.addEventListener("errand-action-result", h);
      return () => window.removeEventListener("errand-action-result", h);
    }, [props.actionId]);
    return (
      <button disabled={state === "loading"} onClick={() => { setState("loading"); fire({ id: props.actionId, label: props.label }); }}
        style={{ display: "inline-flex", alignItems: "center", gap: 8, border: props.primary ? "0" : "1px solid #e5e5e5", background: props.primary ? "#171717" : "#fff", color: props.primary ? "#fff" : "#171717", borderRadius: 999, padding: "11px 20px", fontWeight: 750, fontSize: 14, cursor: state === "loading" ? "wait" : "pointer", opacity: state === "loading" ? .65 : 1 }}>
        {state === "done" ? <Check size={15} /> : <Download size={15} />} {state === "loading" ? "Working…" : state === "error" ? `Retry: ${props.label}` : state === "done" ? "Done — on screen below" : props.label}
      </button>
    );
  },
});

const ProfileCard = defineComponent({
  name: "ProfileCard", description: "Business profile summary card fed into every agent.",
  props: z.object({ name: z.string(), industry: z.string(), reg: z.string(), tax: z.string(), vat: z.string(), currency: z.string(), address: z.string() }),
  component: ({ props }) => (
    <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "18px 20px" }}>
      <div style={{ fontSize: 11, letterSpacing: ".13em", textTransform: "uppercase", color: "#737373", fontWeight: 800 }}>Business profile · feeds every agent</div>
      <div style={{ fontSize: 22, fontWeight: 850, margin: "8px 0 2px" }}>{props.name}</div>
      <div style={{ color: "#737373", fontSize: 14, marginBottom: 12 }}>{props.industry} · {props.address}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, fontSize: 13 }}>
        {[["Registration", props.reg], ["Tax no.", props.tax], ["VAT", props.vat]].map(([k, v]) => (
          <div key={k} style={{ background: "#f5f5f5", borderRadius: 12, padding: "9px 12px" }}><span style={{ color: "#737373", display: "block", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".06em" }}>{k}</span><b>{v}</b></div>
        ))}
      </div>
    </div>
  ),
});

const LOGO_STYLES = [
  { shape: "square", bg: "#171717", fg: "#ffffff", accent: "#171717", name: "Mono square" },
  { shape: "circle", bg: "#ffffff", fg: "#171717", accent: "#404040", name: "Circle badge" },
  { shape: "arch", bg: "#404040", fg: "#ffffff", accent: "#404040", name: "Charcoal arch" },
  { shape: "pill", bg: "#171717", fg: "#ffffff", accent: "#171717", name: "Soft pill" },
  { shape: "outline", bg: "#ffffff", fg: "#171717", accent: "#171717", name: "Outline wordmark" },
  { shape: "dark-round", bg: "#0a0a0a", fg: "#fafafa", accent: "#0a0a0a", name: "Midnight round" },
  { shape: "light-arch", bg: "#e5e5e5", fg: "#171717", accent: "#525252", name: "Light arch" },
  { shape: "invert", bg: "#171717", fg: "#e5e5e5", accent: "#171717", name: "Invert square" },
];
function logoShapeStyle(shape: string): React.CSSProperties {
  switch (shape) {
    case "circle": case "dark-round": return { borderRadius: "50%" };
    case "arch": case "light-arch": return { borderRadius: "999px 999px 18px 18px" };
    case "pill": return { borderRadius: 999 };
    case "outline": return { borderRadius: 18, border: "2px solid #171717" };
    default: return { borderRadius: 18 };
  }
}
function downloadLogoSVG(business: string, initials: string, s: (typeof LOGO_STYLES)[number]) {
  const radius = s.shape === "circle" || s.shape === "dark-round" ? "50%" : s.shape.startsWith("arch") || s.shape === "light-arch" ? "90" : s.shape === "pill" ? "45" : "18";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="${s.shape === "outline" ? "#ffffff" : s.bg}"/><rect x="190" y="70" width="260" height="190" rx="${radius}" fill="${s.shape === "outline" ? "none" : s.bg}" stroke="${s.shape === "outline" ? "#171717" : "none"}" stroke-width="3"/><text x="320" y="185" font-family="Arial,sans-serif" font-size="72" font-weight="800" fill="${s.fg}" text-anchor="middle">${initials}</text><text x="320" y="320" font-family="Arial,sans-serif" font-size="34" font-weight="700" fill="${s.shape === "outline" ? "#171717" : "#ffffff"}" text-anchor="middle">${business}</text></svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const a = document.createElement("a"); a.href = url; a.download = "errand-logo.svg"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
const LogoPicker = defineComponent({
  name: "LogoPicker", description: "Generates 4 logo options for the business. 'Generate new options' creates a fresh set; picking one fires logo-pick with its brand colour; download saves the selected mark as an SVG file.",
  props: z.object({ business: z.string(), industry: z.string() }),
  component: ({ props }) => {
    const [sel, setSel] = useState(0);
    const [batch, setBatch] = useState(0);
    const [aiLogos, setAiLogos] = useState<string[]>([]);
    const [aiBusy, setAiBusy] = useState(false);
    React.useEffect(() => {
      const h = (e: Event) => { const d = (e as CustomEvent<{ images?: string[]; busy?: boolean; done?: boolean }>).detail; if (d?.images) { setAiLogos(d.images); setSel(0); } if (typeof d?.busy === "boolean") setAiBusy(d.busy); };
      window.addEventListener("errand-logos", h);
      return () => window.removeEventListener("errand-logos", h);
    }, []);
    const initials = props.business.split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("") || "E";
    const Icon = /bak|bread|cake|pastry|food/i.test(props.industry) ? Croissant : /coffee/i.test(props.industry) ? Coffee : Sparkles;
    const options = [0, 1, 2, 3].map((i) => LOGO_STYLES[(batch * 4 + i) % LOGO_STYLES.length]);
    const chosen = options[sel] || options[0];
    return (
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 13.5, color: "#737373" }}>Generated for <b style={{ color: "#171717" }}>{props.business}</b> · set {batch + 1}</span>
          <span style={{ display: "flex", gap: 8 }}>
            <button onClick={() => { setBatch((b) => (b + 1) % 2); setSel(0); notifyDone("New logo options generated"); }} style={{ display: "inline-flex", alignItems: "center", gap: 7, border: 0, borderRadius: 999, padding: "9px 16px", fontWeight: 800, fontSize: 13, cursor: "pointer", background: "#171717", color: "#fff" }}><Sparkles size={15} /> Generate new options</button>
            <button onClick={() => { setAiBusy(true); fire({ id: "generate-logo-ai", label: props.business }); }} disabled={aiBusy} style={{ display: "inline-flex", alignItems: "center", gap: 7, border: "1px solid #171717", background: "#fff", borderRadius: 999, padding: "9px 16px", fontWeight: 800, fontSize: 13, cursor: aiBusy ? "wait" : "pointer", color: "#171717", opacity: aiBusy ? .6 : 1 }}><Sparkles size={15} /> {aiBusy ? "Generating with AI…" : "Generate with AI"}</button>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "9px 16px", fontWeight: 750, fontSize: 13, cursor: "pointer", color: "#171717" }}><Upload size={15} /> Upload logo<input type="file" accept="image/png,image/jpeg,image/svg+xml" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => fire({ id: "logo-pick", label: f.name, logoDataUrl: String(r.result) }); r.readAsDataURL(f); e.target.value = ""; }} /></label>
            <button onClick={() => { downloadLogoSVG(props.business, initials, chosen); fire({ id: "logo-download", label: chosen.name }); notifyDone(`Logo downloaded: ${chosen.name}`); }} style={{ border: "1px solid #171717", background: "#fff", borderRadius: 999, padding: "9px 16px", fontWeight: 750, fontSize: 13, cursor: "pointer", color: "#171717" }}>Download SVG</button>
          </span>
        </div>
        {aiLogos.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: ".08em", color: "#737373", marginBottom: 8 }}>AI-GENERATED OPTIONS</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
              {aiLogos.map((src, i) => (
                <button key={i} onClick={() => { fire({ id: "logo-pick", label: `AI logo ${i + 1}`, logoDataUrl: src }); notifyDone(`AI logo ${i + 1} saved to profile`); }} style={{ border: "2px solid #e5e5e5", borderRadius: 18, padding: 10, background: "#fff", cursor: "pointer" }}>
                  <img src={src} alt={`AI logo option ${i + 1}`} style={{ width: "100%", height: 110, objectFit: "contain", borderRadius: 12, background: "#fff" }} />
                  <span style={{ display: "block", marginTop: 8, fontSize: 12.5, fontWeight: 700 }}>AI option {i + 1} — tap to use</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
          {options.map((s, i) => (
            <button key={s.name} onClick={() => { setSel(i); fire({ id: "logo-pick", brand: s.accent, label: s.name }); notifyDone(`Logo picked: ${s.name}`); }}
              style={{ textAlign: "left", border: `2px solid ${sel === i ? "#171717" : "#e5e5e5"}`, borderRadius: 18, padding: 14, background: "#fff", cursor: "pointer" }}>
              <span style={{ display: "grid", placeItems: "center", height: 92, background: s.bg, color: s.fg, fontSize: 30, fontWeight: 900, letterSpacing: "-.02em", ...logoShapeStyle(s.shape) }}>
                {i % 2 === 0 ? initials : <Icon size={40} strokeWidth={1.6} />}
              </span>
              <span style={{ display: "block", marginTop: 10, fontWeight: 750, fontSize: 13.5 }}>{props.business}</span>
              <span style={{ display: "block", color: "#737373", fontSize: 12 }}>{s.name} · brand {s.accent}</span>
              {sel === i && <span style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 6, fontSize: 12.5, fontWeight: 800 }}><Check size={14} /> Selected — applies to PDFs & ads</span>}
            </button>
          ))}
        </div>
      </div>
    );
  },
});

const LedgerRow = defineComponent({
  name: "LedgerRow", description: "One ledger line: date, description, category, signed amount and model confidence.",
  props: z.object({ date: z.string(), desc: z.string(), category: z.string(), amount: z.string(), direction: z.string(), confidence: z.number() }),
  component: ({ props }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, background: "#fff", border: "1px solid #e5e5e5", borderRadius: 14, padding: "11px 15px", fontSize: 13.5 }}>
      <span style={{ color: "#737373", flex: "0 0 64px", fontWeight: 650 }}>{props.date}</span>
      <span style={{ flex: 1, minWidth: 0 }}><b>{props.desc}</b><span style={{ display: "block", color: "#737373", fontSize: 12 }}>{props.category} · {props.confidence}% confident</span></span>
      <b style={{ color: props.direction === "in" ? "#15803d" : "#171717" }}>{props.direction === "in" ? "+" : "−"}{props.amount}</b>
    </div>
  ),
});

const ReviewCard = defineComponent({
  name: "ReviewCard", description: "Low-confidence line needing a human tap: accept the suggestion or cycle the category.",
  props: z.object({ title: z.string(), detail: z.string(), suggested: z.string(), button: z.string() }),
  component: ({ props }) => {
    const cats = [props.suggested, "Stock", "Transport", "Other"];
    const [i, setI] = useState(0); const [done, setDone] = useState(false);
    React.useEffect(() => { setDone(false); setI(0); }, [props.title]);
    return (
      <div style={{ background: done ? "#f0fdf4" : "#fff", border: `1px solid ${done ? "#bbf7d0" : "#e5e5e5"}`, borderRadius: 16, padding: "14px 16px" }}>
        <div style={{ fontWeight: 750, fontSize: 15 }}>{props.title}</div>
        <div style={{ color: "#737373", fontSize: 13, margin: "3px 0 10px" }}>{props.detail}</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: "#737373" }}>Suggested: <b style={{ color: "#171717" }}>{cats[i]}</b></span>
          <button disabled={done} onClick={() => setI((i + 1) % cats.length)} style={{ border: "1px solid #e5e5e5", background: "#fff", borderRadius: 999, padding: "7px 13px", fontWeight: 650, fontSize: 12.5, cursor: "pointer" }}>Recategorise</button>
          <select aria-label="Recategorise" defaultValue={props.suggested} onChange={(e) => { fire({ id: "review-recat", label: props.title, fields: { category: e.target.value } }); }} style={{ border: "1px solid #e5e5e5", borderRadius: 999, padding: "7px 10px", fontSize: 12.5, fontWeight: 700, background: "#fff", color: "#171717" }}>{["Sales","Stock","Market fees","Transport","Wages","Utilities","Bank fees","Other"].map((c) => <option key={c}>{c}</option>)}</select>
          <button onClick={() => { if (!done) { setDone(true); fire({ id: "review-accept", label: props.title }); } }} style={{ border: 0, borderRadius: 999, padding: "8px 15px", fontWeight: 750, fontSize: 12.5, cursor: "pointer", background: done ? "#15803d" : "#171717", color: "#fff" }}>{done ? "✓ Booked" : props.button}</button>
        </div>
      </div>
    );
  },
});

const StatementLine = defineComponent({
  name: "StatementLine", description: "label + amount line inside a statement.",
  props: z.object({ label: z.string(), amount: z.string(), bold: z.boolean() }),
  component: ({ props }) => (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 2px", borderBottom: props.bold ? "2px solid #171717" : "1px solid #e5e5e5", fontWeight: props.bold ? 850 : 500, fontSize: 14.5 }}>
      <span>{props.label}</span><span>{props.amount}</span>
    </div>
  ),
});

const TrendBar = defineComponent({
  name: "TrendBar", description: "One month bar in a trend chart: label, percent height 5-100, preformatted value.",
  props: z.object({ label: z.string(), pct: z.number(), value: z.string() }),
  component: ({ props }) => (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
      <span style={{ fontSize: 12, fontWeight: 750, color: "#525252" }}>{props.value}</span>
      <div style={{ width: "62%", height: 84, display: "flex", alignItems: "flex-end", borderBottom: "2px solid #171717", borderLeft: "1px solid #e5e5e5" }}>
        <div className="dl-bar-fill" style={{ width: "100%", height: `${Math.max(5, Math.min(100, props.pct))}%`, background: "#171717", borderRadius: "8px 8px 3px 3px" }} />
      </div>
      <span style={{ fontSize: 12, color: "#737373", fontWeight: 650 }}>{props.label}</span>
    </div>
  ),
});

const BarChart = defineComponent({
  name: "BarChart", description: "Proportional bar chart: title, comma-separated month labels, comma-separated numeric values (same order), currency symbol. Heights are proportional to value with R y-axis ticks.",
  props: z.object({ title: z.string(), labels: z.string(), values: z.string(), currency: z.string() }),
  component: ({ props }) => {
    const labs = props.labels.split(",").map((s) => s.trim()).filter(Boolean);
    const vals = props.values.split(",").map((s) => Number(s) || 0);
    const max = Math.max(...vals, 1);
    const fmt = (n: number) => `${props.currency}${Math.round(n).toLocaleString("en-US")}`;
    const ticks = [max, max / 2, 0];
    return (
      <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 16, padding: "14px 16px" }}>
        <b style={{ fontSize: 14 }}>{props.title}</b>
        <div style={{ display: "flex", gap: "6%", marginTop: 12, height: 220, alignItems: "stretch" }}>
          <div aria-hidden style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", textAlign: "right", minWidth: 52, paddingBottom: 22, fontSize: 11, color: "#737373", fontWeight: 650 }}>
            {ticks.map((t, i) => <span key={i}>{fmt(t)}</span>)}
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 8, borderBottom: "2px solid #171717", borderLeft: "1px solid #e5e5e5", paddingLeft: 8, position: "relative" }}>
            {vals.map((v, i) => (
              <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#404040", marginBottom: 4, whiteSpace: "nowrap" }}>{fmt(v)}</span>
                <div style={{ width: "72%", height: `${Math.max(3, (v / max) * 78)}%`, background: "#171717", borderRadius: "7px 7px 0 0" }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: "#525252", marginTop: 5, height: 17 }}>{labs[i] || ""}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  },
});

const BudgetSlider = defineComponent({
  name: "BudgetSlider", description: "Editable monthly budget line with a slider; value starts from real spending.",
  props: z.object({ label: z.string(), value: z.number(), max: z.number(), actual: z.string(), currency: z.string().optional() }),
  component: ({ props }) => {
    const [v, setV] = useState(Math.round(props.value / 10) * 10);
    return (
      <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 14, padding: "12px 15px" }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 14.5 }}>{props.label}</b><span style={{ fontWeight: 850 }}>{props.currency || "R"}{v.toLocaleString("en-US")}</span></div>
        <input type="range" min={0} max={props.max} step={10} value={v} onChange={(e) => setV(Number(e.target.value))} style={{ width: "100%", accentColor: "#171717", marginTop: 8 }} />
        <div style={{ fontSize: 12, color: "#737373" }}>Actual last month: {props.actual}</div>
      </div>
    );
  },
});

const AdCard = defineComponent({
  name: "AdCard", description: "One generated ad variation: headline, caption, format (square/story/banner) and product icon keyword.",
  props: z.object({ headline: z.string(), caption: z.string(), format: z.string(), product: z.string(), styleIdx: z.number() }),
  component: ({ props }) => {
    const Icon = /cake/i.test(props.product) ? CakeSlice : /coffee/i.test(props.product) ? Coffee : /sandwich/i.test(props.product) ? Sandwich : Croissant;
    const dark = props.styleIdx % 2 === 0;
    return (
      <div style={{ borderRadius: 18, overflow: "hidden", border: "1px solid #e5e5e5", background: dark ? "#171717" : "#fff", color: dark ? "#fafafa" : "#171717" }}>
        <div style={{ height: props.format === "story" ? 220 : props.format === "banner" ? 110 : 170, display: "grid", placeItems: "center", background: dark ? "linear-gradient(135deg,#262626,#0a0a0a)" : "linear-gradient(135deg,#f5f5f5,#e5e5e5)" }}>
          <Icon size={props.format === "banner" ? 44 : 72} strokeWidth={1.4} />
        </div>
        <div style={{ padding: "14px 16px 16px" }}>
          <div style={{ fontWeight: 850, fontSize: 17, lineHeight: 1.2 }}>{props.headline}</div>
          <div style={{ fontSize: 13, opacity: .75, marginTop: 5, lineHeight: 1.45 }}>{props.caption}</div>
          <span style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
          <button onClick={() => { fire({ id: "ad-copy", label: props.headline, fields: { caption: `${props.headline}\n\n${props.caption}` } }); notifyDone(`Caption copied: ${props.headline}`); }} style={{ border: dark ? "1px solid #404040" : "1px solid #e5e5e5", background: "transparent", color: "inherit", borderRadius: 999, padding: "7px 13px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Copy caption</button>
          <button onClick={() => { const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><rect width="900" height="900" fill="${dark ? "#171717" : "#ffffff"}"/><text x="80" y="420" font-family="Arial" font-size="64" font-weight="800" fill="${dark ? "#fafafa" : "#171717"}">${props.headline}</text><text x="80" y="480" font-family="Arial" font-size="30" fill="${dark ? "#d4d4d4" : "#525252"}">${props.caption}</text></svg>`; const u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); const a = document.createElement("a"); a.href = u; a.download = "errand-ad.svg"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 3000); }} style={{ border: dark ? "1px solid #404040" : "1px solid #e5e5e5", background: "transparent", color: "inherit", borderRadius: 999, padding: "7px 13px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Download ad</button>
        </span>
        </div>
      </div>
    );
  },
});

const ComplianceItem = defineComponent({
  name: "ComplianceItem", description: "One permit/registration card. status: not started, in progress, or done. Tapping advances it.",
  props: z.object({ name: z.string(), authority: z.string(), status: z.string(), hint: z.string() }),
  component: ({ props }) => {
    const order = ["not started", "in progress", "done"];
    const [i, setI] = useState(Math.max(0, order.indexOf(props.status)));
    React.useEffect(() => { setI(Math.max(0, order.indexOf(props.status))); }, [props.name, props.status]);
    return (
      <button onClick={() => { const n = (i + 1) % 3; setI(n); fire({ id: "permit-status", label: props.name, status: order[n] }); }} style={{ textAlign: "left", width: "100%", boxSizing: "border-box", background: "#fff", border: `1px solid ${i === 2 ? "#bbf7d0" : "#e5e5e5"}`, borderRadius: 16, padding: "13px 16px", cursor: "pointer" }}>
        <span style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b style={{ fontSize: 15 }}>{props.name}</b><span style={{ fontSize: 11.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: ".05em", color: i === 2 ? "#15803d" : "#737373", flex: "0 0 auto" }}>{order[i]}</span></span>
        <span style={{ display: "block", color: "#737373", fontSize: 13, marginTop: 3 }}>{props.authority} · {props.hint}</span>
      </button>
    );
  },
});

const MissingInfoForm = defineComponent({
  name: "MissingInfoForm", description: "Short form for only the fields missing from the profile (3 labelled inputs). Save fires missing-info with the entered values.",
  props: z.object({ title: z.string(), first: z.string(), second: z.string(), third: z.string() }),
  component: ({ props }) => {
    const [vals, setVals] = useState({ a: "", b: "", c: "" });
    const labels = [props.first, props.second, props.third]; const keys = ["a", "b", "c"] as const;
    return (
      <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "18px 20px" }}>
        <div style={{ fontWeight: 850, fontSize: 16, marginBottom: 4 }}>{props.title}</div>
        <div style={{ color: "#737373", fontSize: 13, marginBottom: 12 }}>Only what's missing — answers save back to your profile.</div>
        <div style={{ display: "grid", gap: 10 }}>
          {labels.map((label, i) => (
            <label key={label} style={{ fontSize: 13, fontWeight: 650, color: "#525252" }}>{label}
              <input value={vals[keys[i]]} onChange={(e) => setVals({ ...vals, [keys[i]]: e.target.value })} style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 5, border: "1px solid #e5e5e5", borderRadius: 11, padding: "10px 12px", fontSize: 14, background: "#fafafa" }} />
            </label>
          ))}
        </div>
        <button onClick={() => { fire({ id: "missing-info", fields: { [props.first]: vals.a, [props.second]: vals.b, [props.third]: vals.c } }); }} style={{ marginTop: 13, border: 0, borderRadius: 999, padding: "10px 18px", fontWeight: 750, fontSize: 13.5, cursor: "pointer", background: "#171717", color: "#fff" }}>Save to profile</button>
      </div>
    );
  },
});

const DocumentUpload = defineComponent({
  name: "DocumentUpload", description: "Upload slot: reads the file in-browser, shows an image thumbnail or file name preview, and fires document-upload with its data for the host to parse.",
  props: z.object({ label: z.string(), hint: z.string() }),
  component: ({ props }) => {
    const [name, setName] = useState("");
    const [preview, setPreview] = useState("");
    const [busy, setBusy] = useState(false);
    const onFile = async (f: File) => {
      setBusy(true); setName(f.name);
      try {
        if (f.type.startsWith("image/") || f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
          const dataUrl = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
          setPreview(dataUrl);
          fire({ id: "document-upload", fileName: f.name, label: props.label, dataUrl });
        } else {
          const content = await f.text().catch(() => "");
          fire({ id: "document-upload", fileName: f.name, label: props.label, content });
        }
      } finally { setBusy(false); }
    };
    return (
      <label style={{ display: "flex", alignItems: "center", gap: 13, background: "#fff", border: "1.5px dashed #d4d4d4", borderRadius: 16, padding: "14px 16px", cursor: "pointer" }}>
        {preview ? <img src={preview} alt="Upload preview" style={{ width: 52, height: 52, borderRadius: 12, objectFit: "cover", border: "1px solid #e5e5e5" }} /> : <span style={{ width: 40, height: 40, borderRadius: 12, background: "#f5f5f5", display: "grid", placeItems: "center" }}><Upload size={18} /></span>}
        <span style={{ flex: 1 }}><b style={{ fontSize: 14.5 }}>{busy ? "Reading…" : name || props.label}</b><span style={{ display: "block", color: "#737373", fontSize: 12.5 }}>{preview ? "Preview loaded — ready to fill or parse" : props.hint}</span></span>
        <input type="file" accept="image/*,.pdf,.csv,.ics,.txt,.eml" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
      </label>
    );
  },
});

const FieldRow = defineComponent({
  name: "FieldRow", description: "One filled form field preview: label, value from profile, missing flag if empty.",
  props: z.object({ label: z.string(), value: z.string(), missing: z.boolean() }),
  component: ({ props }) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 2px", borderBottom: "1px solid #e5e5e5", fontSize: 14 }}>
      <span style={{ color: "#737373", fontWeight: 650 }}>{props.label}</span>
      {props.missing ? <span style={{ color: "#b91c1c", fontWeight: 750 }}>Not in profile yet</span> : <b>{props.value}</b>}
    </div>
  ),
});

const StepItem = defineComponent({
  name: "StepItem", description: "One guided registration step: number, title, detail, status (todo/active/done). Tapping completes it.",
  props: z.object({ step: z.number(), title: z.string(), detail: z.string(), state: z.string() }),
  component: ({ props }) => {
    const [done, setDone] = useState(props.state === "done");
    return (
      <button onClick={() => { if (!done) { setDone(true); notifyDone(`Step ${props.step}: ${props.title}`); } }} style={{ textAlign: "left", width: "100%", boxSizing: "border-box", display: "flex", gap: 13, background: "#fff", border: `1px solid ${props.state === "active" && !done ? "#171717" : "#e5e5e5"}`, borderRadius: 16, padding: "13px 16px", cursor: "pointer" }}>
        <span style={{ width: 32, height: 32, flex: "0 0 auto", borderRadius: "50%", background: done ? "#171717" : "#f5f5f5", color: done ? "#fff" : "#171717", display: "grid", placeItems: "center", fontWeight: 850, fontSize: 14 }}>{done ? "✓" : props.step}</span>
        <span><b style={{ fontSize: 15 }}>{props.title}</b><span style={{ display: "block", color: "#737373", fontSize: 13, marginTop: 2, lineHeight: 1.45 }}>{props.detail}</span></span>
      </button>
    );
  },
});

const StockAlert = defineComponent({
  name: "StockAlert", description: "Low-stock card: item, qty left vs reorder level, cost. Stepper sets reorder qty, button fires draft-order.",
  props: z.object({ name: z.string(), qty: z.number(), level: z.number(), cost: z.string() }),
  component: ({ props }) => {
    const [n, setN] = useState(Math.max(1, props.level * 2 - props.qty));
    return (
      <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 16, padding: "14px 16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 15 }}>{props.name}</b><span style={{ color: "#b91c1c", fontWeight: 800, fontSize: 13 }}>{props.qty} left · reorder at {props.level}</span></div>
        <div style={{ color: "#737373", fontSize: 13, margin: "3px 0 11px" }}>Cost {props.cost} each{props.qty === 0 ? " · out of stock — order today" : props.qty <= props.level / 2 ? " · below half of reorder level" : ""}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button aria-label={`Decrease ${props.name} quantity`} onClick={() => setN(Math.max(1, n - 1))} style={{ width: 34, height: 34, borderRadius: "50%", border: "1px solid #e5e5e5", background: "#fff", display: "grid", placeItems: "center", cursor: "pointer" }}><Minus size={15} /></button>
          <b style={{ minWidth: 64, textAlign: "center" }}>{n} to order</b>
          <button aria-label={`Increase ${props.name} quantity`} onClick={() => setN(n + 5)} style={{ width: 34, height: 34, borderRadius: "50%", border: "1px solid #e5e5e5", background: "#fff", display: "grid", placeItems: "center", cursor: "pointer" }}><Plus size={15} /></button>
          <button onClick={() => { fire({ id: "draft-order", label: `${props.name} × ${n}` }); }} style={{ marginLeft: "auto", border: 0, borderRadius: 999, padding: "9px 16px", fontWeight: 750, fontSize: 13, cursor: "pointer", background: "#171717", color: "#fff" }}>Draft order</button>
        </div>
      </div>
    );
  },
});

const CalendarDay = defineComponent({
  name: "CalendarDay", description: "One calendar day tile: weekday/date label, event count text, highlight state (today/market/deadline/todo).",
  props: z.object({ label: z.string(), detail: z.string(), state: z.string() }),
  component: ({ props }) => {
    const hot = props.state !== "todo";
    return (
      <div style={{ background: hot ? "#171717" : "#fff", color: hot ? "#fafafa" : "#171717", border: `1px solid ${hot ? "#171717" : "#e5e5e5"}`, borderRadius: 16, padding: "13px 14px", minHeight: 104 }}>
        <div style={{ fontWeight: 850, fontSize: 14 }}>{props.label}</div>
        <div style={{ fontSize: 12.5, opacity: .75, marginTop: 6, lineHeight: 1.45 }}>{props.detail}</div>
        {hot && <div style={{ marginTop: 8, fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: ".07em", color: "#a3a3a3" }}>{props.state}</div>}
      </div>
    );
  },
});


const ReportPicker = defineComponent({
  name: "ReportPicker", description: "Branded report generator: pick a date range, then download an income statement, balance sheet or cash flow PDF with the business logo.",
  props: z.object({ from: z.string(), to: z.string() }),
  component: ({ props }) => {
    const [from, setFrom] = useState(props.from);
    const [to, setTo] = useState(props.to);
    const [err, setErr] = useState("");
    const [busy, setBusy] = useState("");
    const go = (kind: string) => {
      if (!from || !to || from > to) { setErr("Choose a valid range — From must be on or before To."); return; }
      setErr(""); setBusy(kind);
      fire({ id: "download-report", label: kind, fields: { kind, from, to } });
      setTimeout(() => setBusy(""), 2500);
    };
    const inp: React.CSSProperties = { border: "1px solid #e5e5e5", borderRadius: 10, padding: "9px 12px", fontSize: 14, fontWeight: 700, color: "#171717", background: "#fff" };
    const btn = (primary: boolean): React.CSSProperties => ({ display: "inline-flex", alignItems: "center", gap: 7, border: primary ? "0" : "1px solid #e5e5e5", borderRadius: 999, padding: "10px 18px", fontWeight: 750, fontSize: 14, cursor: "pointer", background: primary ? "#171717" : "#fff", color: primary ? "#fff" : "#171717" });
    return (
      <div style={{ background: "#fff", border: "1px solid #e5e5e5", borderRadius: 18, padding: "18px 20px" }}>
        <div style={{ fontSize: 11, letterSpacing: ".13em", textTransform: "uppercase", color: "#737373", fontWeight: 800 }}>Branded PDFs · logo on every page</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end", marginTop: 14 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 750, color: "#525252" }}>From<input type="date" value={from} min="2025-01-01" max="2030-12-31" onChange={(e) => setFrom(e.target.value)} style={inp} /></label>
          <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 750, color: "#525252" }}>To<input type="date" value={to} min="2025-01-01" max="2030-12-31" onChange={(e) => setTo(e.target.value)} style={inp} /></label>
        </div>
        {err && <div style={{ marginTop: 10, fontSize: 13, color: "#b42318", fontWeight: 700 }}>{err}</div>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
          <button style={btn(true)} onClick={() => go("income")}><Download size={15} /> {busy === "income" ? "Building…" : "Income statement"}</button>
          <button style={btn(false)} onClick={() => go("balance")}><Download size={15} /> {busy === "balance" ? "Building…" : "Balance sheet"}</button>
          <button style={btn(false)} onClick={() => go("cashflow")}><Download size={15} /> {busy === "cashflow" ? "Building…" : "Cash flow"}</button>
        </div>
      </div>
    );
  },
});

const Note = defineComponent({
  name: "Note", description: "Short verdict line closing a screen.",
  props: z.object({ text: z.string() }),
  component: ({ props }) => (
    <div style={{ borderLeft: "4px solid #171717", background: "#f5f5f5", borderRadius: "0 12px 12px 0", padding: "11px 15px", fontSize: 14, lineHeight: 1.5, color: "#404040" }}>{props.text}</div>
  ),
});

/* ---------------- containers ---------------- */

const Leaf = z.union([Stat.ref, ProfileCard.ref, LogoPicker.ref, LedgerRow.ref, ReviewCard.ref, StatementLine.ref, TrendBar.ref, BarChart.ref, BudgetSlider.ref, AdCard.ref, ComplianceItem.ref, MissingInfoForm.ref, DocumentUpload.ref, FieldRow.ref, StepItem.ref, StockAlert.ref, CalendarDay.ref, Note.ref, ActionButton.ref, ReportPicker.ref]);

const Section = defineComponent({
  name: "Section", description: "Titled group of cards/widgets inside a screen.",
  props: z.object({ title: z.string(), children: z.array(Leaf) }),
  component: ({ props, renderNode }) => (
    <section>
      <h3 style={{ margin: "4px 2px 10px", fontSize: 12, letterSpacing: ".13em", textTransform: "uppercase", color: "#737373", fontWeight: 800 }}>{props.title}</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>{renderNode(props.children)}</div>
    </section>
  ),
});

const Grid = defineComponent({
  name: "Grid", description: "Responsive two-column layout for cards such as stats, ads, stock and calendar days.",
  props: z.object({ children: z.array(Leaf) }),
  component: ({ props, renderNode }) => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 10 }}>{renderNode(props.children)}</div>
  ),
});

const ScreenChild = z.union([Stat.ref, ProfileCard.ref, LogoPicker.ref, Section.ref, Grid.ref, Note.ref, ActionButton.ref, DocumentUpload.ref, MissingInfoForm.ref]);

const Stack = defineComponent({
  name: "Stack", description: "Root of every Errand answer: a full agent screen with title, subtitle and sections. Always use Stack as root.",
  props: z.object({ title: z.string(), subtitle: z.string(), children: z.array(ScreenChild) }),
  component: ({ props, renderNode }) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <header>
        <h2 style={{ margin: 0, fontSize: 27, lineHeight: 1.12, fontWeight: 850, color: "#171717", letterSpacing: "-.02em" }}>{props.title}</h2>
        <p style={{ margin: "6px 0 0", fontSize: 14.5, color: "#737373", lineHeight: 1.5 }}>{props.subtitle}</p>
      </header>
      {renderNode(props.children)}
    </div>
  ),
});

const doneAction = defineAction({
  name: "Done", description: "Record a completed agent action.",
  params: z.object({ text: z.string() }),
});

export const library = createLibrary({
  id: "errand",
  root: "Stack",
  components: [Stack, Section, Grid, Stat, ProfileCard, LogoPicker, LedgerRow, ReviewCard, StatementLine, TrendBar, BarChart, BudgetSlider, AdCard, ComplianceItem, MissingInfoForm, DocumentUpload, FieldRow, StepItem, StockAlert, CalendarDay, Note, ActionButton, ReportPicker],
  actions: [doneAction],
});

export const promptOptions = {
  preamble:
    "You are Errand, an AI back-office for a small business. One Business Profile (included in context) feeds every answer. Reply with exactly one Stack root containing Section/Grid screens built from: Stat, ProfileCard, LogoPicker, LedgerRow, ReviewCard, StatementLine, TrendBar, BudgetSlider, AdCard, ComplianceItem, MissingInfoForm, DocumentUpload, FieldRow, StepItem, StockAlert, CalendarDay, Note, ActionButton. Choose the agent screen that fits: books=LedgerTable rows + ReviewCards; financials=StatementLines + TrendBars + BudgetSliders; ads=Stat + ActionButton generate-ads + Note (never AdCard placeholders — the host app renders the real generated ad gallery with lightbox and editor below the program); compliance=ComplianceItems + MissingInfoForm + FieldRows (never mark signature fields filled); registration=StepItems; stock=StockAlerts; calendar=CalendarDays. Concrete amounts, dates and names from the profile/ledger. Every screen ends with an ActionButton or Note. No prose outside the program. Never sign anything.",
  examples: [
    `root = Stack("Books — November so far", "Sales in, costs categorised. 2 lines need your eye.", [hero, review,rows, verdict])
hero = Stat("Net this month", "+$1,240", "Income $3,860 · spending $2,620 · from 24 bank lines")
review = Section("Needs review", [r1])
r1 = ReviewCard("Corner Store — $86", "Cash slip photo, handwriting unclear on the category.", "Stock", "Accept")
rows = Section("Ledger", [l1, l2])
l1 = LedgerRow("Nov 3", "Market day sales", "Sales", "640", "in", 98)
l2 = LedgerRow("Nov 4", "Flour & eggs — MetroWholesale", "Stock", "212", "out", 94)
verdict = Note("Verdict: accept the 2 review lines and November is filed. Export for Xero is one tap below.")`,
  ],
};
