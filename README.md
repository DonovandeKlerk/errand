# Errand — your business, handled

One business profile feeds a team of agents (books, financials, stock, calendar, ads, permits, registration) that render whole working screens for a small business — books that balance from the ledger rows on screen, ads with your real product photo composited by a design engine, and forms filled from your profile.

**Live demo:** https://errand-mauve.vercel.app/

![Errand Overview for Golden Crust Bakes: December net, reviews to check, low stock, and agent shortcuts](public/press/overview.png)

![A generated Errand ad: real product cutout, logo, headline, price badge and contact footer](public/demo/ad-1.png)

## Demo in 60 seconds

1. **Use demo business** (Golden Crust Bakes) on the start screen.
2. **Overview** — net, review lines and low stock are computed live from your data.
3. Ask the command bar: **“What did I make last month?”** — a November earnings card (sales, costs, net, top lines) streams into the thread, computed from the ledger.
4. **Books → Accept** a review line — totals and Overview counts update immediately.
5. **Ad agent → Generate 4 ads** — one AI scene (4-step flux, ≤768px) plus sharp crop/compose variations; when free credits are used up, saved designs show instead.
6. **Permits → Download PDF** — the vendor-permit form, filled from your profile (signature left blank for you).

## What OpenUI renders (generative UI)

The model streams an OpenUI program; the host renders it with a custom component library (`src/lib/errand-library.tsx`, spec generated to `src/generated/spec.json`):

- **Layout:** `Stack` (screen root), `Section`, `Grid`
- **Numbers:** `Stat`, `StatementLine`, `LedgerRow`, `BarChart` (proportional, R-axis ticks), `BudgetSlider` (drag-to-edit budget lines)
- **Reviews & forms:** `ReviewCard`, `ProfileCard`, `FieldRow`, `MissingInfoForm`, `ComplianceItem`
- **Stock & calendar:** `StockAlert`, `CalendarDay`, `StepItem`
- **Brand & ads:** `LogoPicker` (SVG templates + AI options), `AdCard`, `DocumentUpload`
- **Actions:** `ActionButton`, `Note` verdicts

Screens render instantly from a local deterministic program, then the live agent refreshes them in the background (12s cap). Numbers always come from local data — the model writes words only. Screen specs and photos cache in IndexedDB, keyed by a hash of the underlying data, so edits invalidate dependent screens at once.

## How ads work

Real-product mode generates only a blank background scene (flux-1-schnell, 4 steps, once per request), composites your background-removed product cutout with sharp, then lays out headline/logo/price/footer with a design engine: calmest-region placement, WCAG contrast with scrim fallback, collision checks, and a 0–100 design score (re-layout if under 80). Variations are crops, copy and layouts of the one scene — never four model calls. Identical prompts are served from a prompt-hash cache. Text is rendered as font paths (embedded Montserrat/DejaVu), so headlines are never model-drawn gibberish.

## Tech stack

- Next.js 16 + React 19, OpenUI (`@openuidev/react-lang`, intelligent-ui-library), Vercel AI SDK
- Model: OpenUI Gateway (`google/gemini-4-hydrogen-free` default)
- Images: Cloudflare Workers AI (flux-1-schnell scenes/logos, flux-2-klein-4b restyle)
- PDF: pdf-lib · Background removal: browser-local (@imgly) · Storage cache: IndexedDB + optional Supabase Storage mirrors

## Free tiers used

- **OpenUI Gateway** free models for the agent.
- **Cloudflare Workers AI** free daily neuron allocation (10,000/day) — counted per day in `/api/health` as `cloudflareNeuronsToday` / `neuronsLeftToday`, shown in the app as “AI images left today: N”. When used up, saved/demo designs show and new ones unlock at 02:00 SAST.
- **Vercel** hosting · **Supabase** optional (app runs offline-first without it).

## Local setup

```bash
npm install
cp .env.example .env.local   # fill in THESYS_API_KEY (npm run generate:apiKey), CF_ACCOUNT_ID, CF_API_TOKEN
npm run dev                  # runs `openui generate` first (predev), opens http://localhost:3000
```

Node 24. After editing `src/lib/errand-library.tsx`, run `npm run generate` to refresh `src/generated/spec.json` before building. Health check: `GET /api/health` → `{ ok, model, cloudflareNeuronsToday, supabase, lastChat, … }`.

## Environment variables

See [`.env.example`](.env.example): `THESYS_API_KEY`, `THESYS_MODEL`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `IMAGE_PROVIDER`, optional `SUPABASE_*`, `DEMO_USER_ID`, `APP_ID`. No secrets are committed.

## Licence

MIT — see [LICENSE](LICENSE).
