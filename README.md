# BA Center store

Bilingual (Arabic / English) online store for Iraq with cash on delivery, plus an admin panel for
orders, customers, inventory batches, purchases, expenses, revenue/profit reports, content and team
permissions.

Stack: Next.js 16 (App Router) · React 19 · Drizzle ORM · PostgreSQL (Supabase) · deployed on Vercel.

## Run locally

```bash
npm install
cp .env.example .env.local   # then fill in the values below
npm run dev                  # http://localhost:3000, admin at /admin
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `ADMIN_PASSWORD` | Owner password for `/admin` (until a password is saved from Settings) |
| `ADMIN_SESSION_SECRET` | Long random string used to sign admin sessions |

Set the same three variables in the Vercel project for production.

## Database migrations

SQL migrations live in `drizzle/` and are applied in file-name order (Supabase SQL editor or `psql`).
Each file is written to be safe to run more than once. The app no longer alters tables while serving
requests, so a new migration must be applied before deploying code that needs it.

## Deployment

`vercel.json` pins server functions to `icn1` (Seoul), the same region as the Supabase database.
A product page needs several database round trips; with the functions in Washington each trip
crossed the Pacific. Keep the two regions together if either one moves.

## How the main pieces work

**Storefront caching.** Product, stock and store-settings reads are cached across requests
(`src/lib/products.ts`, `src/lib/settings.ts`). Every write that changes them calls
`invalidateCatalog()` or `invalidateSettings()` from `src/lib/cache-tags.ts`; add the call to any
new code that writes products, stock, orders or settings. The cache also expires on its own
(60 s for the catalog, 5 min for settings).

**Images.** Uploaded images are stored in the `media` table and served by `/api/media/[id]`.
Add `?w=` to get a resized WebP (snapped to the widths in `MEDIA_WIDTHS`); `mediaSrc()` and
`mediaSrcSet()` in `src/lib/types.ts` build those URLs. Responses are cached for a year on the CDN.
New uploads larger than 400 KB or 2000 px are stored as a 2000 px WebP.

**Inventory.** Stock is tracked per colour (`product_variants.stock`) and per purchase batch
(`inventory_batches`, which carry the purchase cost). Rule: batches never hold more units than
stock. Units beyond the batches are "unbatched" (cost unknown); they can be sold, and such a sale
records its cost as unknown. Sales consume batches oldest first. Every stock change goes through
`adjustStock`, `receiveInventoryBatch` or `consumeInventoryBatches` in `src/lib/orders.ts` so the
movement ledger and batches stay consistent — never update `stock` directly.

**Pending orders reserve, confirmed orders deduct.** `stock` is the physical stock on hand. A
pending order only reserves its units (nothing is deducted, no batch is consumed). What the store
can sell is `on hand − reserved` (`src/lib/reservations.ts`); storefront, cart, checkout and
manual orders all use it. Moving an order to confirmed/processing/shipped/delivered deducts the
units FIFO and snapshots their purchase cost; moving it back to pending, cancelled or returned puts
them back. Any status can be chosen from the order page (jumps are confirmed and reversible).

**Money.** Amounts are integer IQD. Revenue and profit are recognised when an order is delivered
and are reported on its delivery date (`orders.delivered_at`), in Baghdad calendar days
(`src/lib/report-period.ts`). Product profit = product revenue after the order discount
(split across lines by value) − purchase cost; delivery and COD fees are excluded. Every admin
page computes these through `src/lib/finance.ts`; lines with an unknown purchase cost are reported
separately and left out of COGS, profit and margin.

**Offers (time-limited sales).** `promotions` (admin → Offers & Sales) lower prices for the whole
store, categories or chosen products between a start and an end time: percent off, an amount off
each unit, or a fixed sale price. They are applied when products are read (`src/lib/promotions.ts`),
after the catalog cache, so a sale starts and stops on time; the lowest price wins when several
apply. Cart and checkout charge the offer price and each order line keeps `listPrice`,
`promotionId` and `promotionName`. Coupons apply on top of offer prices.

**Notifications & tracking.** Admin → Notifications & tracking. New orders are sent (after the
response, via `after()`) to Telegram (bot from @BotFather; "Find my chat" reads the bot's updates)
and/or WhatsApp through CallMeBot (free, own number only) — `src/lib/notify.ts`. The bot token and
API key stay server-side (`src/lib/integrations.ts`). Meta Pixel, GA4 and Microsoft Clarity IDs are
validated and injected on the storefront only (`src/components/tracking.tsx`); events go through
`src/lib/track.ts` (view item, add to cart, begin checkout, purchase with the order number as
event/transaction ID, currency IQD).

**WhatsApp (Cloud API).** `src/lib/whatsapp`: `rules.ts` (texts, phones, errors, signatures; no I/O), `events.ts` (which
order change deserves a message), `queue.ts` (sending, retries, limits), `inbound.ts` (customer messages and buttons),
`client.ts` (Graph API). `wa_messages` is both the history and the queue: a row is taken with `FOR UPDATE SKIP LOCKED`, carries
one `dedupe_key` per order and event, and only moves forward (queued → sending → accepted → sent → delivered → read). Status
messages wait `delaySeconds` and are checked against the order again before sending. An answer lost after Meta took the message
stays "sending" for ten minutes; the delivery webhook settles it, so it is not sent twice. Account problems (expired key,
billing) pause the queue instead of failing messages. Inside the 24-hour window order updates go as free-form replies.
Chat: staff send text, photos, video, files, voice notes (`voice.ts` moves the browser's WebM/Opus into Ogg, the only form WhatsApp
plays as a voice note), quotes, reactions, saved replies (`replies.ts`) and pieces from the shop (`product-card.ts`). `files.ts` judges
a file by its bytes; one over 4 MB arrives in parts (`uploads/[id]`). `wa_files` (`drizzle/0044`) keeps those parts for a moment and our
own copies of photos, voice notes and files up to 3 MB, because Meta deletes them after 7 days; videos are not kept. `whatsapp-live.tsx`
asks `/live` for a short stamp (3 s in the chats, 30 s elsewhere) and rings.
Setup: apply `drizzle/0043` and `0044`, connect the number in Admin → WhatsApp → Settings, then run `docs/whatsapp-cron.sql`. Keys are
encrypted with `ADMIN_SESSION_SECRET` (or `WHATSAPP_KEY`); changing it means entering them again. Any new code that changes an
order's status should call `announceStatus()`.

**Marketing (Admin → Marketing).** Campaigns are rows in `wa_campaigns`; their recipients are ordinary queue rows with
`kind = 'campaign'`, always behind order messages. `consent.ts` is the only place that records permission: what a person says on
WhatsApp beats the checkout box and staff. `audience-rules.ts` decides who fits (pure, also used in the browser), `campaigns.ts`
submits the text to Meta, freezes the list at the start, spreads it over 10:00–21:00 Baghdad within the daily limit, pauses on
too many stops or failures, and works out results. Consent and the daily limit are checked again for each person at sending.
"Direct" orders followed a press on the campaign's button (`/t/c-…`) or used its code; the wider figure is every order a
recipient placed within seven days.

**Coupons.** A coupon use is claimed atomically at checkout (so a limited coupon can't be
over-used) and given back if the order is cancelled, returned or deleted.

## Checks

```bash
npm run typecheck
npm run lint
npm run test:whatsapp       # rules only
npm run test:whatsapp-e2e   # full path against a stand-in for Meta; see the top of the script
# End-to-end checks for stock, money and permissions. They create data: local database only.
TEST_BASE_URL=http://localhost:3000 DATABASE_URL=postgresql://...local... ADMIN_PASSWORD=... node scripts/e2e-audit.cjs
# Unit checks for the money formulas
node --experimental-strip-types scripts/financial-calculation-test.mjs
```

Notes from earlier versions are kept in `docs/history/`.

## Editing wholesale invoices

Admin → Wholesale → **Edit** opens the latest delivered wholesale invoice. Update trader details,
products, quantities, wholesale/retail prices, discount and note, then save. Inventory changes only
by the quantity difference; retained units keep their original cost snapshots and accounting dates.
Recorded receipts are preserved. An unpaid increase becomes credit; a total below receipts is rejected
until the refund is resolved. Cancelled/returned invoices cannot be edited. A stale editor must reload
after another edit or payment. No database migration is required.

```bash
npm run test:wholesale  # isolated in-memory PostgreSQL, never the production database
```

### Wholesale workspace and receipt studio

The wholesale workspace includes invoice/trader views, search, payment-state and date filters,
pagination, CSV export and a focused invoice-details view. Phones use invoice cards with visible
edit, detail and receipt actions. Staff without sales-manage permission can view but cannot edit.

**Receipt design** opens a live preview with store branding, logo upload/URL, contact details,
editable field labels, visible columns, terms, signatures, accent colour and density. A4 and 80 mm
thermal layouts are available. Templates are saved server-side in the existing `settings` table
under `wholesaleReceipt` and reused on the printable invoice route; no migration is required.
Printing hides the designer controls and repeats table headers for multi-page invoices.

**Manage payments** also allows correcting an existing receipt's amount or note. The original
receipt ID/date remain unchanged, the old/new values are audited, and the invoice balance is
reconciled in one transaction. A zero correction reverses the recorded receipt without deleting
its identity. This corrects the accounting record; it does not initiate an external bank refund.
The invoice editor can switch a fully collected invoice between cash and credit; any unpaid
increase stays credit. Existing inventory and cost protections remain in force.
