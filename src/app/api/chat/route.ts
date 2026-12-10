import librarySpec from "@/generated/spec.json";
import { createOpenAI } from "@ai-sdk/openai";
import { generateSystemPrompt } from "@openuidev/lang-core";
import { streamText, tool, stepCountIs } from "ai";
import { z } from "zod";
import { programFor, DEMO_PROFILE, SEED_LEDGER, type BusinessProfile } from "@/lib/programs";

export const runtime = "nodejs";

/** Real agent: model (OpenUI Gateway) with tools over the client's live context.
 *  Without THESYS_API_KEY it returns the deterministic agent program instead of failing. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { prompt?: string; profile?: BusinessProfile; context?: Record<string, unknown> };
  const text = (body.prompt || "").trim();
  const prof = body.profile || DEMO_PROFILE;
  const ctx = body.context || {};
  if (!text) return Response.json({ error: "prompt required" }, { status: 400 });
  const local = () => new Response(programFor(text, prof), { headers: { "content-type": "text/plain; charset=utf-8", "x-errand-mode": "demo" } });
  const apiKey = process.env.THESYS_API_KEY;
  if (!apiKey) return local();
  try {
    const { promptOptions, ...library } = librarySpec as typeof librarySpec & { promptOptions: never };
    const openai = createOpenAI({ baseURL: "https://api.thesys.dev/v1", apiKey });
    const system = generateSystemPrompt({ cloud: true, library, promptOptions }) +
      `\nBusiness profile (context): ${JSON.stringify(prof)}. Currency ${prof.currency}. Use tools for live numbers; never invent amounts, and never add, change or delete ledger rows. Screen titles and section names are FIXED: use exactly "Books — this month", "Needs your eyes", "Financials & budget", "Income statement", "Stock", "Calendar", "Ad agent", "Business profile" — never rename them. Amounts: whole numbers with the currency symbol prefixed (e.g. R640), never floats, NaN or undefined. Stall fees are category "Market fees". Never write a lone "CURRENCY R" tile, never write "keep tax invoices for all R purchases", and avoid hedged copy ("if registered", "Needs your answer") when the profile data is known. Today's date is ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} — include today's date in your answer whenever you refer to timing, deadlines or "today".`;
    const tools = {
      getProfile: tool({ description: "Get the business profile", inputSchema: z.object({}), execute: async () => prof }),
      getLedger: tool({ description: "Get ledger lines (seed plus imports)", inputSchema: z.object({}), execute: async () => ({ lines: SEED_LEDGER, imported: ctx.txns || [] }) }),
      getStock: tool({ description: "Get low-stock items", inputSchema: z.object({}), execute: async () => ctx.stock || [] }),
      getCalendar: tool({ description: "Get calendar events", inputSchema: z.object({}), execute: async () => ctx.events || [] }),
      getInbox: tool({ description: "Get important emails", inputSchema: z.object({}), execute: async () => ctx.emails || [] }),
      generateAd: tool({ description: "Note that ad images are generated via /api/ad; return ad copy plan", inputSchema: z.object({ product: z.string() }), execute: async ({ product }) => ({ product, instruction: "Render 4 AdCards with ActionButton generate-ads so the host generates real images." }) }),
      generateLogo: tool({ description: "Note logo generation happens via /api/logo; render LogoPicker", inputSchema: z.object({ style: z.string() }), execute: async ({ style }) => ({ style, instruction: "Render LogoPicker; host generates AI options." }) }),
      fillForm: tool({ description: "Plan a form fill from profile", inputSchema: z.object({ form: z.string() }), execute: async ({ form }) => ({ form, profile: prof, instruction: "Render FieldRows from profile, MissingInfoForm for gaps, signature blank." }) }),
      draftOrder: tool({ description: "Draft a purchase order for an item", inputSchema: z.object({ item: z.string(), qty: z.number() }), execute: async ({ item, qty }) => ({ item, qty, instruction: "Render StockAlert with ActionButton draft-order." }) }),
    };
    const result = streamText({ model: openai.chat("google/gemini-4-hydrogen-free"), system, prompt: text, tools, stopWhen: stepCountIs(6), maxOutputTokens: 1200, abortSignal: req.signal });
    const enc = new TextEncoder();
    const stream = new ReadableStream({ async start(c) { try { for await (const ch of result.textStream) c.enqueue(enc.encode(ch)); c.close(); } catch { c.enqueue(enc.encode(programFor(text, prof))); c.close(); } } });
    return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "x-errand-mode": "live" } });
  } catch { return local(); }
}
