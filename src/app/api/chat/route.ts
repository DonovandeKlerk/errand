import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { streamText, tool, stepCountIs } from "ai";
import { z } from "zod";
import { programFor, classify, DEMO_PROFILE, SEED_LEDGER, type BusinessProfile, type LedgerLine } from "@/lib/programs";
import { recordChat } from "@/lib/diag";

export const runtime = "nodejs";
const MODEL = process.env.THESYS_MODEL || "google/gemini-4-hydrogen-free";

/** Real agent: model (OpenUI Gateway) with tools over the client's live context.
 *  The live model sometimes finishes with tool calls and ZERO text (verified live:
 *  HTTP 200, 0 bytes — the ""Couldn't refresh"" bug). An empty stream is therefore
 *  treated as a failure here on the server: we log status/chars/ms/error, record
 *  diagnostics for /api/health, and fall back to the deterministic program built
 *  from the same data, so the client always receives a non-empty screen. */
export async function POST(req: Request) {
  const started = Date.now();
  const body = (await req.json().catch(() => ({}))) as { prompt?: string; profile?: BusinessProfile; context?: Record<string, unknown> };
  const text = (body.prompt || "").trim();
  const prof = body.profile || DEMO_PROFILE;
  const ctx = body.context || {};
  if (!text) return Response.json({ error: "prompt required" }, { status: 400 });
  const extra = (ctx.ledgerExtra as LedgerLine[]) || [];
  const progOpts = { reviews: (ctx.reviews as string[]) || [], stockItems: (ctx.stock as { name: string; qty: number; par: number; unit: number }[]) || [], userEvents: (ctx.events as { title: string; when: string }[]) || [], neuronsLeft: typeof ctx.neuronsLeft === "number" ? (ctx.neuronsLeft as number) : null };
  const local = () => programFor(text, prof, extra, undefined, progOpts);
  const fallback = (reason: string, ms: number) => {
    const spec = local();
    recordChat({ status: 200, mode: "fallback", chars: spec.length, ms, model: MODEL, error: reason });
    return new Response(spec, { headers: { "content-type": "text/plain; charset=utf-8", "x-errand-mode": "fallback", "x-errand-fallback-reason": reason.slice(0, 80) } });
  };
  // Questions that ask for computed numbers are answered deterministically from the
  // ledger (never a cached screen, never model-typed numbers).
  if (classify(text) === "answer") return fallback("deterministic-answer", Date.now() - started);
  const apiKey = process.env.THESYS_API_KEY;
  if (!apiKey) return fallback("no-api-key", Date.now() - started);
  try {
    const { promptOptions, ...library } = librarySpec as typeof librarySpec & { promptOptions: never };
    const openai = createOpenAI({ baseURL: "https://api.thesys.dev/v1", apiKey });
    const system = generateSystemPrompt({ cloud: true, library, promptOptions }) +
      `\nBusiness profile (context): ${JSON.stringify(prof)}. Currency ${prof.currency}. Use tools for live numbers; never invent amounts, and never add, change or delete ledger rows. Screen titles and section names are FIXED: use exactly "Books — this month", "Needs your eyes", "Financials & budget", "Income statement", "Stock", "Calendar", "Ad agent", "Business profile" — never rename them. Amounts: whole numbers with the currency symbol prefixed (e.g. R640), never floats, NaN or undefined. Stall fees are category "Market fees". Never write a lone "CURRENCY R" tile, never write "keep tax invoices for all R purchases", and avoid hedged copy ("if registered", "Needs your answer") when the profile data is known. Today's date is ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} — include today's date in your answer whenever you refer to timing, deadlines or "today". You MUST end with a complete Stack program as your final text — tool calls alone are not an answer.`;
    const tools = {
      getProfile: tool({ description: "Get the business profile", inputSchema: z.object({}), execute: async () => prof }),
      getLedger: tool({ description: "Get ledger lines (seed plus client ledger)", inputSchema: z.object({}), execute: async () => ({ lines: [...extra, ...SEED_LEDGER], imported: ctx.txns || [] }) }),
      getStock: tool({ description: "Get low-stock items", inputSchema: z.object({}), execute: async () => ctx.stock || [] }),
      getCalendar: tool({ description: "Get calendar events", inputSchema: z.object({}), execute: async () => ctx.events || [] }),
      getInbox: tool({ description: "Get important emails", inputSchema: z.object({}), execute: async () => ctx.emails || [] }),
      generateAd: tool({ description: "Note that ad images are generated via /api/ad; return ad copy plan", inputSchema: z.object({ product: z.string() }), execute: async ({ product }) => ({ product, instruction: "Render 4 AdCards with ActionButton generate-ads so the host generates real images." }) }),
      generateLogo: tool({ description: "Note logo generation happens via /api/logo; render LogoPicker", inputSchema: z.object({ style: z.string() }), execute: async ({ style }) => ({ style, instruction: "Render LogoPicker; host generates AI options." }) }),
      fillForm: tool({ description: "Plan a form fill from profile", inputSchema: z.object({ form: z.string() }), execute: async ({ form }) => ({ form, profile: prof, instruction: "Render FieldRows from profile, MissingInfoForm for gaps, signature blank." }) }),
      draftOrder: tool({ description: "Draft a purchase order for an item", inputSchema: z.object({ item: z.string(), qty: z.number() }), execute: async ({ item, qty }) => ({ item, qty, instruction: "Render StockAlert with ActionButton draft-order." }) }),
    };
    const result = streamText({ model: openai.chat(MODEL), system, prompt: text, tools, stopWhen: stepCountIs(6), maxOutputTokens: 1200, abortSignal: req.signal });
    const enc = new TextEncoder();
    const stream = new ReadableStream({ async start(c) {
      let acc = "";
      try {
        for await (const ch of result.textStream) { acc += ch; c.enqueue(enc.encode(ch)); }
        const ms = Date.now() - started;
        if (!acc.trim()) {
          // Verified failure mode: model finished (tool calls only) with no text.
          let reason = "empty-model-output";
          try { reason = `empty-model-output finish=${await result.finishReason}`; } catch { /* keep */ }
          console.warn(`[chat] EMPTY stream after ${ms}ms — falling back to deterministic program`);
          c.enqueue(enc.encode(local()));
          recordChat({ status: 200, mode: "fallback", chars: local().length, ms, model: MODEL, error: reason });
        } else {
          recordChat({ status: 200, mode: "live", chars: acc.length, ms, model: MODEL });
        }
        c.close();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`[chat] stream error after ${Date.now() - started}ms: ${msg}`);
        if (!acc.trim()) { try { c.enqueue(enc.encode(local())); } catch { /* closed */ } }
        recordChat({ status: 200, mode: "fallback", chars: acc.trim() ? acc.length : local().length, ms: Date.now() - started, model: MODEL, error: msg.slice(0, 200) });
        try { c.close(); } catch { /* already closed */ }
      }
    } });
    return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "x-errand-mode": "live" } });
  } catch (e) {
    return fallback(e instanceof Error ? e.message.slice(0, 160) : "route-error", Date.now() - started);
  }
}
