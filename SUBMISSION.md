# Submission — Errand

**Project:** Errand
**Pitch:** Your business, handled — one agent that keeps your books, ads, stock and permits done. (97 chars)
**Track:** Application

**Description:** Errand is a generative-UI business agent for a one-person home bakery, Golden Crust Bakes. OpenUI components render live screens — Overview, Books, Financials, Ad agent, Permits, Stock, Calendar, Product Library — and the agent fills them with real, computed state: month-true ledger totals, a proportional sales chart, budget sliders, and ads composited from the user's own product photos. Every number on screen is calculated from the underlying rows, never typed by the model, and image generation degrades gracefully to saved designs when free credits run out. Built with Next.js on Vercel, Supabase, and Cloudflare Workers AI free tiers.

## How we used OpenUI

Errand is built on OpenUI (Thesys). The agent doesn't answer in chat bubbles — it renders interactive components, generated on the fly from typed specs:

- **`OverviewCard` / stat cards** — December net, review count and low-stock counts are computed from ledger rows and stock items, so the screen is always true after any change.
- **`LedgerTable` (Books)** — bank lines grouped by month with confidence scores; accepting a line invalidates cached screens and updates Overview instantly.
- **`BarChart` + `BudgetSlider`s (Financials)** — a proportional Jul–Dec sales chart with rand ticks, and five budget sliders that feed the PDF export.
- **`AdGallery`** — four ads composed server-side (sharp): real product cutout, transparent logo, headline, price badge and contact footer from the profile; click to enlarge, Edit + Save persists.
- **`EarningsCard`** — "What did I make last month?" is classified server-side and computed deterministically from the ledger (Nov: R1,931 / −R1,227 / +R704), never model-typed.
- **`ProductLibrary`, `StockTable`, `CalendarGrid`, `PermitForm`, `LogoStudio`** — each is its own generative screen with real forms: photo library with seeded demo products, daily stock decrements, a bounded date picker, and a permit PDF filled from the profile with the signature left blank.

## Links

- Live demo: https://errand-mauve.vercel.app/?demo=1
- Repo: https://github.com/DonovandeKlerk/errand
- Video: [VIDEO URL]

## Draft X post (280 chars)

I built Errand with @openuidev: an agent that keeps a small bakery's books, ads, stock and permits handled — screens rendered live, every total computed, never made up. Watch [VIDEO] · try it https://errand-mauve.vercel.app/?demo=1 #BurnTheChat
