# Moonloom — configurable online store

One codebase for any kind of store (fashion, electronics, beauty, home...). Shoppers browse, filter, add to cart and
check out as a guest or with an account (cash on delivery / bank transfer). The admin configures the whole look and the
catalogue from the browser or from one Excel file.

- **Frontend:** React 18 + Vite + React Router (`web/`), mobile first
- **Backend:** Hono on a Cloudflare Worker (`api/`); serves the API **and** the built React app
- **Database:** Cloudflare D1 by default, Neon Postgres by changing environment variables only
- **Email:** Resend. **Images:** by URL, or uploaded to R2 (optional)

## Contents
1. [Quick start](#quick-start) · 2. [Deploy](#deploy-to-cloudflare) · 3. [Database](#database) ·
4. [Environment variables](#environment-variables) · 5. [Security](#security-changes-only-from-the-app) ·
6. [Admin guide](#admin-guide) · 7. [Excel import](#excel-import) · 8. [Email](#email) · [Promotional videos](#promotional-videos) · [Promotions](#promotions--discounts) · [Customers](#customers) ·
9. [Shopper features](#shopper-features) · 10. [How to](#how-to) · 11. [Scripts & npm commands](#scripts--npm-commands) · 12. [Syncing D1 and Postgres](#syncing-d1-and-postgres) ·
13. [Browser tests (E2E)](#browser-tests-e2e) · 14. [Project layout](#project-layout) · 15. [Notes](#notes--limits) · [Subscriptions & Console](#subscriptions-selling-moonloom-as-a-service) · [Keyboard](#keyboard--speed-for-data-entry) · [Admin wiki](#admin-wiki) · [Branches](#branches-physical-stores) · [Warehouses & stock](#warehouses-stock-ledger-transfers-and-expiry) · [POS](#pos-the-till) · [Reports](#reports)

---

## Quick start
```bash
npm install && npm --prefix web install
cp .dev.vars.example .dev.vars            # set JWT_SECRET (any long random text)
npm run build:web
npm run db:migrate:local && npm run db:seed:local
npm run dev:api                           # http://localhost:8787  (API + built site)
# optional hot-reload UI in a 2nd terminal:
npm run dev:web                           # http://localhost:5173  (proxies /api to 8787)
```
Admin: `/admin`. Default login `admin@moonloom.pk` / `ChangeMe123!`. Set `ADMIN_EMAIL` / `ADMIN_PASSWORD` before
running the seed, and change the password right after deploy.

Seeds: `db:seed:*` loads a demo store (100 products, 1,000 variants). `db:seed:empty:*` creates only the admin user,
settings and built-in filters. Both are idempotent-safe to re-run on an empty database.

## Deploy to Cloudflare
```bash
npx wrangler d1 create moonloom                 # paste database_id into wrangler.toml
npx wrangler r2 bucket create moonloom-media    # optional: admin image upload (else delete [[r2_buckets]])
npx wrangler secret put JWT_SECRET              # long random string, keep it stable
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' npm run db:migrate:remote && npm run db:seed:empty:remote
npm run deploy
```
Then log in at `/admin`, open **Import** and upload the sample workbook (or your own), or build the catalogue by hand.

**A second store** (e.g. electronicsxyz.com) is a separate deploy: its own Worker name, D1 database and domain in
`wrangler.toml`, then:
```bash
npx wrangler d1 create electronicsxyz
npm run db:migrate:remote        # replace the database name "moonloom" in the db:* scripts with yours
ADMIN_EMAIL=you@electronicsxyz.com ADMIN_PASSWORD='a-strong-password' \
  node scripts/seed.mjs --empty --preset=electronics && npx wrangler d1 execute electronicsxyz --remote --file=db/seed.sql
npx wrangler secret put JWT_SECRET && npm run deploy
```
Presets: `fashion` (default), `electronics`, `beauty`, `general`.

## Import from another shop (Shopify)
Admin, **Import**, then **From another shop (Shopify)** (an Excel file is the other option on the same page). It connects to the old shop, reads it page by page and saves into this one. The old shop is
only read, never changed.

1. In Shopify: Settings, Apps, Develop apps, create an app, give it `read_products` and `read_orders` (and `read_all_orders`
   if you want orders older than 60 days: Shopify only shows an app the last 60 days without it), install it, copy the Admin API
   access token.
2. Paste the store address (`my-shop.myshopify.com`) and the token. The token is used while the page is open and is not saved.
3. Choose products, orders and picture copying. If the old shop sells in another currency, give the rate to rupees.
4. **Practice run** checks everything and saves nothing. **Bring everything over** does it.

What comes over: products with their variants, SKU, barcode, stock, prices, compare-at price and cost; collections as
categories (the first collection of a product); descriptions without HTML; pictures (copied into this shop's storage, so they
stay if Shopify closes); drafts stay hidden. Orders come over as past orders `SH1001`, with status, payment, tracking and totals:
stock is not changed and nobody is emailed. Orders have no login attached, so a customer who signs up here with the same email
and phone sees them in My orders. Running it again is safe: products are updated by their handle, orders already here are skipped.

Not moved: themes and apps, customer passwords, customers who never ordered, discount codes, gift cards, metafields,
translations. A third product option is joined onto the size (`M / Slim`).

**Other platforms.** A source is one file in `api/services/migrate/sources/` that returns plain product and order records
(the contract is at the top of `api/admin/services/migrate/index.js`) and is listed there. The screen, the importer, order saving and
picture copying are shared, so WooCommerce, Daraz or a CSV exporter only need their own file.

Tested against a stand-in Shopify (`npm run test:sources`, and the `move` end-to-end section) that answers in Shopify's documented
shapes. It has not been run against a live Shopify store: if Shopify changes a field, the connector reports Shopify's own message.

## Flash sales and campaigns
When many shoppers buy the same product at once (a marketing campaign, a sale at midnight):

- **The last item is sold once.** Checkout checks the stock inside the same database step that saves the order and takes the
  stock. If two shoppers buy the last piece at the same moment, one gets it and the other is told "Only 0 left of ..."; the
  whole second order is rolled back, so stock can never go below zero. The same holds for a branch's stock.
- **Order numbers never clash.** If two orders draw the same number at the same moment, the second draws again.
- **Browsing stays fast.** The catalogue is kept in memory and only reloaded when the data version moves, and checkout does not
  move that version.
- **Before a campaign, raise `ORDER_LIMIT_PER_HOUR`.** The default `10` orders per IP address per hour is right for a normal
  day, but many mobile networks in Pakistan put thousands of phones behind one address, and those shoppers would be told
  "Too many orders from your network". `50` to `100` is a safe campaign value (set it in the Worker's variables and deploy).
  Turn on the CAPTCHA (`TURNSTILE_SITE_KEY`) at the same time so bots cannot use the extra room.
- **Test it:** `npm run e2e:serve` in one terminal, then `npm run test:load` in another. It makes 120 shoppers buy a product
  with 20 in stock at the same moment and fails if even one extra order is saved, stock goes below zero, anyone gets a server
  error, browsing stops, or checkout is slow. `--stock=1000 --buyers=300` shows how fast a store can take orders when
  everyone can buy. On a laptop a store takes about 40 orders a second. A real Cloudflare store will differ, so run the same
  script (`--url=https://your-test-store`) against a copy of your store, never your live one: it creates a product and orders.

## Database
Every database change is a numbered file in `db/migrations/` (`0001_baseline.sql`, `0002_...sql`, ...). The same files run on
Cloudflare D1 and on Postgres. A database remembers which files it has run and runs only the new ones, oldest first, so
updating a shop to a new version is always: run the migrate command for its database.

| Database | Update the tables | Seed (new shop only) |
|---|---|---|
| **Cloudflare D1** | `npm run db:migrate:remote` (local: `db:migrate:local`) | `db:seed:remote` or `db:seed:empty:remote` |
| **Postgres / Neon** | `DATABASE_URL=postgres://... npm run db:migrate:pg` | `npm run db:pg:apply` (migrates, then seeds) |

`npm run db:status` shows what a database has run and what is waiting (`-- --pg`, `-- --remote` pick the database).
The eStore Operations Console and `db-sync.mjs` run the same migrations for you.

### Database migrations
From now on, **never change a table by editing an existing file.** Add a new one:

1. `npm run db:new -- add_courier_notes` creates the next number (`0002_add_courier_notes.sql`) with the rules at the top.
2. Write the change (for example `ALTER TABLE order_shipments ADD COLUMN note TEXT;`).
3. `npm run db:lock` records the file's fingerprint, then `npm run test:migrations` (set `TEST_PG_URL` to an empty Postgres
   database to also test Postgres) and `npm run db:migrate:local`.

How it works:
- **D1** uses wrangler's own `d1_migrations` table and `migrations_dir`, so `wrangler d1 migrations apply` and our scripts agree.
- **Postgres** uses a `schema_migrations` table that also keeps a checksum of each file. Editing a file that has already run is
  refused. Each file runs in one transaction with its record, so a failing file changes nothing.
- A database that has run migrations this code does not have is refused (update the code first).
- Databases made by the old single `migration.sql` are adopted automatically: the baseline only uses `IF NOT EXISTS`.
- One file must work on both SQLite and Postgres: one statement per `ADD COLUMN`, no `ADD COLUMN IF NOT EXISTS`,
  no `DO $$`/PL-pgSQL, no `DROP COLUMN`/type changes. A new table also goes in `api/admin/services/store/clearData.js`.
- Caveat for old shops: the baseline was edited while it was the single file, so a shop created before a column was added to
  an existing `CREATE TABLE` may lack that column (for example the `order_shipments` columns added with returns handling).
  Such a shop needs a one-off catch-up `ALTER` migration; new shops are unaffected.

Switch to Postgres with environment only: create a Neon project, run the command above, then
`wrangler secret put DATABASE_URL` and set `DB_DRIVER = "postgres"` in `[vars]`. Switch back with `DB_DRIVER = "d1"`
(data is not copied automatically - use the [sync script](#syncing-d1-and-postgres)). SQL is portable (`?` placeholders, TEXT ids, `ON CONFLICT`); the adapter converts
placeholders for Postgres.

## Environment variables
Production: secrets with `wrangler secret put NAME`, plain values under `[vars]` in `wrangler.toml`.
Local: everything in `.dev.vars` (copy `.dev.vars.example`).

| Variable | Required | Where to get it / what to set |
|---|---|---|
| `JWT_SECRET` | yes | You invent it: `openssl rand -base64 48`. Signs logins. Changing it logs everyone out |
| `DB_DRIVER` | no (`d1`) | `d1` or `postgres` |
| `DATABASE_URL` | Postgres only | Neon console → project → Connection details. Also used by the sync script |
| `D1_NAME` | no | D1 database name for the sync script (default: `database_name` in `wrangler.toml`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | at seed time | You choose; used once by `seed.mjs` to create the admin |
| `RESEND_API_KEY` | for email | resend.com → verify your domain → API Keys (starts with `re_`) |
| `PUBLIC_URL` | no | Store address, used for links inside emails (defaults to the site address) |
| `APP_ORIGINS` | no | Extra allowed origins, comma separated, e.g. `https://www.example.com,https://example.com` |
| `GUARD_ADMIN_WRITES` | no (`on`) | `off` lets admin API calls work without the app (scripts) |
| `GUARD_ORDERS` | no (`on`) | `off` does the same for `POST /api/orders` |
| `APP_SECRET` | no | Another random string that signs the app token (defaults to `JWT_SECRET`) |
| `ORDER_LIMIT_PER_HOUR` | no (`10`) | Orders per IP address per hour, `0` = unlimited |
| `TURNSTILE_SITE_KEY` | no | Cloudflare dashboard → Turnstile → Add widget → Site key (public, put in `[vars]`) |
| `TURNSTILE_SECRET` | no | Same widget → Secret key (secret). Both keys needed to turn the CAPTCHA on |
| `CACHE_TTL_SECONDS` | no (`30`) | How long the server may keep the catalog, categories, promotions and settings in memory. It also drops them the moment anything is changed through the app, so this only covers promotions that start or end by the clock. `0` turns the cache off |

## Security: changes only from the app
Admin changes (products, categories, filters, import, settings, email, order status...) and order placement are
accepted only from the store's own pages:
1. The browser must say the request comes from the app (`Origin`/`Referer` = this site or `APP_ORIGINS`). Other websites,
   Postman and plain `curl` get **403**. CORS is closed to other origins. `localhost` is accepted only when the API itself
   runs on localhost (so `npm run dev` just works).
2. Every change must carry a signed token (`X-App-Token`, valid 30 minutes) that only `POST /api/app-token` hands out,
   and only to an allowed origin. The app fetches and renews it automatically (`web/src/shared/api/client.js`).
3. Admin routes also need an admin login. Orders also have the per-IP hourly limit and the optional Turnstile CAPTCHA
   (the server verifies the token; the checkout shows the widget when `TURNSTILE_SITE_KEY` is set).

Be aware: this stops casual and automated misuse, but code running in a browser can never be made impossible to
imitate. Someone who copies the app's exact requests (right Origin, fresh token) is still limited by the admin login,
the order limit and the CAPTCHA. Turn on Turnstile for orders, use a strong admin password, and consider Cloudflare
Access in front of `/admin`.
To call the admin API from your own script: set `GUARD_ADMIN_WRITES=off`, or send `Origin` plus a token from
`POST /api/app-token` (see `tests/manual/import-xlsx.mjs`).
Code: `api/shared/middleware/appGuard.js`, `api/shared/lib/appToken.js`, `api/storefront/services/orders/gate.js`, `api/storefront/services/orders/turnstile.js`.

---

## Admin guide
Dark left menu on desktop, grouped as **Sell** (Dashboard, Orders, Products, Categories, Customers), **Storefront**
(Filters, Appearance, Email) and **Tools** (Import, Settings). On phones it becomes a bottom tab bar with a "More" sheet.
Tables become cards on phones; long lists use infinite scroll.

### The admin has its own fixed look
Admin → Appearance changes **only the shop**. While any admin page is open, the storefront theme is switched off
(`enterAdmin()` in `web/src/shared/lib/theme.js` removes the storefront CSS variables from `<html>` and sets
`data-area="admin"`), so sheets, toasts and dropdowns that render outside the page also keep the admin look. Going back to
the store restores the saved theme. The admin tokens (colours, radius, font) live in `web/src/admin/styles/admin-theme.css`;
edit that one file to restyle the admin. Appearance previews are iframes of the real shop, so they still show the
shop theme.

Every form explains itself: labels say what a field is, a hint says what it does, an example shows the format, units
(Rs.) sit inside the box, optional fields are tagged, and settings show a "what shoppers will see" summary. Destructive
actions use a confirm dialog (not the browser popup), long forms have a save bar that shows "Unsaved changes", and empty
lists say what to do next. Reusable pieces: `components/admin/ui/` (`FormSection`, `Callout`, `Toolbar`, `SaveBar`,
`Badge`, `EmptyBlock`, `Confirm`) and `components/ui/Field.jsx` (`hint`, `example`, `prefix`, `suffix`, `optional`).

### Appearance (live preview on mobile and desktop)
- **Template:** 17 starting points (fashion, electronics, beauty, jewelry and luxury, home and furniture, kids, sports, grocery, bridal and lawn wear, mobile and gadgets (dark), pharmacy, books and stationery, bakery and food, marketplace style, single product shop, editorial lookbook, clean and minimal).
- **Brand & wording:** name, tagline, logo, symbol (also the tab icon), menu labels, announcement bar, search hint,
  currency, product option names (Size/Color, Storage/Color, RAM/Model...).
- **Colours & fonts:** 10 colour schemes or your own, corner style, 13 fonts, button shape.
- **Header & menu:** logo left/centered, light/brand/dark, how many categories show before "More", and the phone bottom bar (bar, floating or off).
- **Seasonal look:** Ramadan, Eid, Independence Day or Black Friday. Pick one and its dates (suggested for you; the moon-based ones should be checked) and the shop wears it between those dates (its two colours, announcement and banner words) and goes back to normal by itself. The saved look is never changed. The date is read in the shopper's browser.
- **Home page:** layout (Classic, Split, Tiles, Grid, One hero product, Category sidebar, Lookbook; the hero product is chosen by its page address), banner with up to 3 extra slides (each can have a silent looping background video, except in the slim Grid and Category sidebar styles: an uploaded MP4/WebM/MOV up to 25 MB, or a YouTube or Vimeo link; skipped for visitors who prefer reduced motion), rows (new, sale, recommended,
  a category, category shortcuts, benefits), promo banners, text blocks.
- **Shop & cards:** product listing design (Grid, Detailed list, Magazine, Staggered, Showcase, Compact), card style,
  photo shape, hover photo, colour dots, and the **filter panel look**: sidebar or top bar, boxed or plain, spacing,
  counts, sections open at first, and **panel colours** (Follow theme, Light, Tinted, Dark, Custom).
- **Footer:** style, text, contact details, hours. Contact details plus the WhatsApp number in Settings also appear on `/contact`.

### Filters (max 10)
Admin → Filters decides what shoppers can filter by. Built-in filters (Category, Price, Size, Color) can be reordered,
renamed, restyled (chips / list / swatches) or hidden; their options come from categories, prices and in-stock variants.
Add **custom filters** (Brand, Material, Processor...) and tag products under *Product → Filters & attributes*.
At most **10** filters in total (built-ins count). A live preview shows the result.
On the shop, each filter shows its **5 most popular options** (most products first; sizes keep their natural order),
with **Show 10 more** to reveal the next 10 and **Show less** at the end. Options a shopper has selected always stay
visible. This works in the sidebar, the top-bar pop-ups and the phone sheet. Price ranges are not paged.
URL form: `/shop?brand=nidra&size=M&minPrice=500`. The price filter is a two-handle slider (`PriceRange.jsx`) whose scale follows the shop's own price cuts, with typed numbers beside it. The banner can wear a pattern (Appearance → Colours → Banner pattern, `theme.art`, drawn from `api/shared/lib/heroArt.js`). Faceted search runs in memory (fine up to a few thousand products).

### Products and variants
Each product has photos, price, optional original price, category, filter tags and **variants**
(option 1 × option 2, e.g. Size × Colour). The generator creates all combinations: **"Stock each"** is the starting
quantity given to every new variant. Each variant has its own stock, SKU and an optional **price**.
- Empty variant price = the product price. The product page shows "From <lowest>" until an option is chosen; the price,
  total and cart line follow the selected variant, and checkout re-prices from the database.
- Listings, sorting and the price filter use the lowest variant price; cards show "From …" when prices differ. The
  strike-through original price shows only when the cheapest option is the base price.

### Orders
Status flow: pending → confirmed → shipped → delivered (or cancelled). Cancelling returns stock; un-cancelling takes it
out again. Each status change can email the customer (see Email).

**Returns.** Logged-in customers can return items from a *delivered* order in My Account, within the number of days set in
Settings → Returns (0 = off). They pick items and a reason; you *Approve* or *Refuse* (with a reason), then *Mark as received*
(refund amount, note, put back in stock or not). You can also record a return yourself with the *returned* status chip. When every
item is back the order becomes *returned* and leaves revenue. Refunds are paid by you; the amount is stored and shown to the
customer. Guests have no account, so their returns are recorded by you. Emails: return requested / approved / refused / received.
The return form is a side panel; customers can attach up to 5 photos (8 MB) or videos (25 MB) that you see on the return. Uploads need the
store's R2 bucket (created automatically for new stores; without it the form still works, just without attachments).

**Guests can track and return too.** The shop has a **Track your order** page (`/track`, linked in the footer, the mobile menu, the order
confirmation and the order emails of guest orders). The customer enters the order number and the phone used at checkout (any format:
`+92 300…`, `0300-…`), sees the status, courier and tracking link, and can ask for a return with photos or videos just like a signed-in
customer. Both must match, wrong tries are counted per network address (15 in 15 minutes, then a short wait) and nothing about the
order is revealed on a mismatch. Orders also join an account: automatically at sign-up when the **email and phone** both match an
earlier guest order (an email alone is not proof, nobody has confirmed it), or by the customer in My orders → **Add an order**
(number + phone). Existing stores need *Update* once (it adds a small `track_attempts` table).

**Tracking.** Choosing *shipped* opens a short form: courier (TCS, Leopards, PostEx, DHL, FedEx, UPS … or "Other courier" with your
own name and a link), tracking number, and an optional link (write `{tracking_number}` where the number goes). All of it is
optional, and you can add, correct or remove it later with *Edit tracking*, with a switch to email the customer the new details.
The customer sees courier, number and a "Track your parcel" button on the order in My Account and in the "shipped" email.
The courier list is `CARRIERS` in `api/shared/services/orders/tracking.js`; add a row there to offer another courier.

---

## Excel import
Admin → **Import** sets up or updates a whole store from one `.xlsx` workbook. Download the **Sample store** (Voltix
electronics: 24 products, 61 variants, filters, look) or the **Blank template** from the page
(`web/public/sample-store.xlsx`, `blank-template.xlsx`; rebuild with `python3 scripts/make-sample-xlsx.py`).

1. Drag the file in (or browse). It is read in the browser; the page shows the sheets found with row counts.
2. Choose **Add & update** (upsert by name/slug, never deletes) or **Replace catalogue** (removes products, categories
   and, if a Filters sheet exists, custom filters first; orders are kept; needs the Categories and Products sheets).
3. **Check file** changes nothing and lists problems by sheet and row. **Import now** unlocks when the check is clean.

| Sheet | Columns (`*` required) |
|---|---|
| Store | `Key`, `Value`: `template` (preset id), `store_name`, `tagline`, `primary`, `accent`, `font`, `hero_*`, `listing_style`, `filter_position`, `option1_label`, `option2_label`, `currency_symbol`, `shipping_fee`, `free_shipping_over`, `whatsapp`, `email`, `phone`, `address`, `hours`, `footer_about` ... |
| HomeRows | `type` (categories / rail / perks), `title`, `source` (newest, sale, recommended, category:slug) |
| Categories | `name`*, `slug`, `image_url`, `sort_order`, `active` |
| Filters | `label`*, `display` (chips/list/swatches), `values` (comma list; colours `Name:#hex`), `collapsed`, `active`. The labels "Colour"/"Storage" (your option names) add values to the built-in filters |
| Products | `name`*, `category`*, `price`*, `compare_at_price`, `cost_price` (your purchase price), `description`, `images`, `slug`, `featured`, `active`, `stock`, plus one `filter:<Label>` column per filter |
| Variants | `product`*, `size`, `color`, `sku`, `stock`*, `price` (optional; blank = product price), `cost_price` (optional; blank = the product's purchase price) |
| Branches | `name`*, `address`*, `lat`*, `lng`*, `city`, `phone`, `email`, `hours`, `delivers`, `pickup`, `radius_km`, `delivery_fee`, `active`. Needs the Branches extra. Matched by name. Products and Variants then take one `stock:<Branch name>` column per branch |
| Cashiers | `name`*, `email`*, `password` (required for a new login; blank keeps the old one), `branch`*, `phone`, `max_discount_pct`, `can_refund`. Needs the Till extra. Matched by email |
| BranchStaff | `name`*, `email`*, `password`, `branch`*, `phone`. Needs the Branches extra |
| Pharmacists | `name`*, `email`*, `password`, `phone`, `license_no`. Needs the Prescriptions extra |
| Promotions | `name`*, `kind`* (product / variant / bundle / order), `type`* (percent / amount / fixed for bundles), `value`*, `items` (`Product`, or `Product \| Size \| Colour`, several separated by `;`, `x2` for a quantity), `code`, `min_order`, `usage_limit`, `starts_at`, `ends_at`, `badge`, `description`, `active`. Matched by name |
| Coupons | `code`*, `type`*, `value`*, `name`, `min_order`, `usage_limit`, `starts_at`, `ends_at`, `active`, `description`. An order-wide promotion with a code. Matched by code |

The extra sheets follow the same rules as the admin screens (limits, passwords, one email = one login, dates, codes) and are checked before anything is saved. A sheet for an add-on that is switched off is skipped with a warning. Stock for stores with branches comes from the `stock:<Branch>` columns. Passwords in a workbook are plain text: use such files for local setups, and change the passwords on a live store. In *Replace catalogue* mode a Promotions or Coupons sheet also replaces the existing promotions; people and branches are never removed by an import.

**Purchase prices:** `cost_price` is optional on both sheets. A blank cell (or a file without the column) keeps the price already saved, so importing an older file never wipes your costs. Values must be whole numbers from 0 to 10,000,000 (the same limits as the admin forms; `price` is checked against the maximum too). Costs are admin-only and never shown to shoppers.

**Pharmacy:** the Products sheet also takes `rx_required` (yes/no). A blank cell or a missing column leaves the flag alone. It only asks for a prescription once the Prescriptions extra is on.

**Full test store:** `web/public/full-store.xlsx` ("Moonloom Mart", also a download card on the Import page) sets up a local store with every feature: 2 branches with 2 cashiers each, a manager per branch, 2 pharmacists, 7 promotions and 3 coupons (switch the Branches, Till and Prescriptions add-ons on first; the Read me sheet lists the logins), plus: store look and shipping, home rows, 7 categories (one hidden), filters (list, chips, colour swatches, sizes), 28 products with variants, sale and purchase prices, barcodes, low and sold-out stock, a hidden product, medicines with `rx_required`, and four coming-soon products (dated, price to be announced, date to be announced, not shown before launch). Use *Replace catalogue* for a clean start. Rebuild it with `python3 scripts/make-full-store-xlsx.py`. Customers and orders are shop data, not workbook data.

**Demo activity for every user type.** An Excel import cannot create orders, shoppers, prescriptions, till sales or stock transfers, so after importing `full-store.xlsx` run `npm run demo` (it signs in as the admin with `--admin-email` / `--admin-password`, default `admin@moonloom.pk` / `ChangeMe123!`, and uses `--url`, default `http://localhost:8787`). It talks to the store over HTTP, like the apps do, and creates: PostEx, TCS and Leopards turned on in Practice mode with parcels in every state (on the way, delivered with cash to collect, cash settled, failed delivery, returns waiting and received back, a bank-transfer order, booked and not yet booked); shoppers with orders in every status, pickup and delivery, coupons, returns (approved, refused, waiting) and prescriptions (approved, refused, waiting); six cashiers with shifts that are open, exact, short and over, split payments, discounts, a coupon, refunds and a held cart; and for managers and storekeepers dated expiry batches, transfers in every state, write-offs (waiting, approved, refused, auto-approved) and a stock count. The sign-ins are on the workbook's *Demo logins* sheet. It refuses to run twice (`--again` forces it). Code: `scripts/demo-activity.mjs` and `scripts/demo/`.

**Messages (Inbox).** An extra the service owner switches on from the Console (*store → Messages card*; the setting also sets how many days a closed conversation is kept, default 30, 0 = delete when closed). Logged-in shoppers get *Account → Messages* and write to the store; staff answer in *Admin → Messages*. No email is sent: each side sees an unread count (the shopper in the account menu, staff in the admin menu), refreshed every minute and every 15 seconds while a conversation is open. Guests have no inbox. The first message of every conversation gets an automatic reply asking for the order number and what the question is about, or the product and what the shopper wants to know (the shopper picks An order / A product / Something else; the built-in wording is `autoText` in the inbox service, and the Console's *Messages settings* panel can replace it per topic; `{order}` in the order text becomes the order number). A shopper can have one open conversation at a time (it ends when staff close it, or after 14 days without a message) and send 20 messages an hour. Old closed conversations are deleted by the next request after the keep-days pass (no scheduled job). Code: `api/shared/services/inbox`, `web/src/shared/components/inbox`, table migration `0011_inbox.sql`. Tested with unit tests on SQLite only, not against real D1 or Postgres.

**Clear all store data.** *Admin → Settings → Danger zone → Clear all store data* opens a sidebar panel that lists what will be deleted and unlocks the button only after you type `delete` (the server checks the word too: `POST /api/admin/clear-data` with `{ "confirm": "delete" }`). It removes the catalogue, orders, customers, staff logins, branches, warehouses, stock, till data, prescriptions, promotions and custom filters in one atomic step. It keeps the admin login, the store look and settings, and the add-ons and limits on the plan. Images already uploaded are not deleted.

Limits: 5,000 rows per sheet, 5 MB file, images are URLs, max 10 filters. All writes are validated first, then saved in
batches of 50. Developer check: `node tests/manual/import-xlsx.mjs [file.xlsx] [--dry] [--mode=replace]` against `wrangler dev`.

## Promotional videos

A product can have one video, shown under its photos (Product form → **Video**), a promotion or bundle can have one on the Offers page (Promotion form → **Video**), and each home banner slide can have a silent looping background video (Appearance → Home → banner). Two kinds are accepted, checked on the server (`api/shared/lib/video.js`): a file uploaded to the store (MP4, WebM or MOV, up to 25 MB, stored in R2 and served at `/api/media/…` with Range support so it can be skipped through), or a YouTube or Vimeo link, which plays in a frame inside the page and costs the store no bandwidth. Anything else is refused. Banner videos are muted, loop, have no controls and are not shown to visitors whose device asks for reduced motion (they get the banner image). The product video lives in `products.video_url` (migration `0016`), the promotion video in `discounts.video_url` (migration `0017`); the banner video in `hero.video_url` of the look settings. Excel import and export do not carry videos. `tests/unit/video.test.mjs` and the e2e section `video` check the rules.

## Email
Powered by Resend. Customers get an email when they **create an account**, **place an order**, and when an admin
**changes the order status** (confirmed, shipped, delivered, cancelled; "pending" sends nothing). Sending runs in the
background: it never slows or breaks checkout, and every attempt is listed under Admin → Email → Log.

Setup: create a Resend account, verify your domain, create an API key, `wrangler secret put RESEND_API_KEY`, then
Admin → Email → Sending: sender name/address (on your verified domain), reply-to, optional copy of each new order.
Without a key, emails are skipped and logged as "skipped".

Designer: 7 templates (Welcome, Order placed, Confirmed, Shipped, Tracking update, Delivered, Cancelled), each with subject, heading,
message, order summary on/off, button text/link, and an on/off switch. Placeholders: `{{name}}`, `{{order_number}}`,
`{{total}}`, `{{address}}`, `{{store_name}}` and more (listed in the editor). Four layouts (Classic, Minimal, Bold,
Card). Colours, corners, button shape, header style, logo and name follow Appearance by default; switch "Follow store
theme" off for custom colours. Live preview with sample data; "Send test" sends the unsaved draft.
Code: `api/services/email/`, `api/admin/routes/email.js`.

---

## Promotions & discounts

Admin → **Promotions** handles everything time-based. Four kinds:

| Kind | What it does |
|---|---|
| Product sale | % or Rs. off one or more products |
| Variant sale | Discount on one exact size/colour of a product |
| Bundle | Several products sold together for % off, Rs. off or a fixed set price |
| Whole order | Money off the cart, with an optional minimum order |

Each can have a start and end date (it goes live and stops on its own), a badge, a note, an optional **promo code** and a usage limit. No code = applies automatically while live; with a code = only when the shopper types it at checkout.

**How prices combine:** the best single product/variant offer is used per item (offers never stack) → bundles then replace complete sets with the bundle price → one order-level discount (best automatic one or the typed code) comes off the rest. Prices are always calculated on the server; the browser only sends what is in the cart and the code.

**On the store:** sale badge and price on product cards, a deal banner with countdown on the product page, "Bundle & save" cards (add the whole bundle at once), an Offers page (`/deals`) plus a home-page strip, a promo-code box in cart and checkout, and discount lines on receipts and emails. Shoppers can also heart products; they show under Account → Saved.

## Purchase price & profit

Each product has an optional **Purchase price** (what one item costs you); a variant can override it. The product form shows your profit and margin per item as you type. The price is stored on each order line at the time of sale, so later cost changes don't rewrite past profit, and it is never sent to shoppers (storefront and order APIs leave it out). The Dashboard shows **Profit** (items sold − purchase prices − discounts given), the margin, and **Given as discounts**, for All time / 7 / 30 / 90 days. Orders containing an item with no purchase price are left out of profit and counted in a notice, so the number is never a guess. The Excel import can set them (`cost_price` columns).

## Field limits

Every length and number limit lives in one file, `api/shared/lib/limits.js`. The server enforces it and the web forms import the same file, so a form never allows what the server would reject. Examples: product name 150 characters, description 4,000, price up to Rs. 10,000,000, stock up to 100,000, 100 variants per product, 8 images, promo percent up to 95, password 8–128 characters. Change a number there and both sides follow. Long text boxes show a live counter near the limit.

## Customers

Admin → **Customers** lists registered customers with spend, last order and offers opt-in; filter by *Accepts offers*, *Repeat buyers* or *No orders*. Click one to see their preferences (contact method, offer emails, size, colour, payment), shopping behaviour (top categories, sizes, colours, codes used), saved items, addresses and orders.

## Shopper features
- **Mobile first:** bottom tab bar, menu drawer, full-screen search with live results, bottom-sheet filters
  ("Show N results"), sticky add-to-cart bar, custom dropdowns.
- **Search:** one search box, in the navbar (on phones the header icon opens `/search`). Recent searches, highlighted
  matches, helpful "no results" page. Shop and search can flip between the store's listing design and a list; the choice
  is remembered (and can be set in Account → Preferences).
- **Checkout:** guest, "create account at checkout" (user + order saved in one transaction, customer logged in, and the
  delivery address saved as their first address), or logged in: no form, the saved addresses are shown to pick from (the
  preferred one is chosen), or "Use a different address" with a tick to save it. Prices, stock and shipping are recalculated
  on the server.
- **Shopper area (`/shopper`, like `/admin`; the old `/account` address redirects):** Orders with progress tracker, tracking, cancel (while pending/confirmed) and *Return items* (after
  delivery), Addresses (up to 5; sign-up takes an optional address; "Make preferred" picks the one chosen at checkout), Preferences (contact method, payment, usual size/colour, list view), Profile (details,
  password). Built like the admin (side menu, top bar, page titles, stat tiles, bottom tabs on a phone) in the store's colours and fonts. Logout is in the navbar.

## How to
Short recipes for the things people do most. Admin screens are under `/admin`.

**Run it on your computer**
1. `npm install && npm --prefix web install`, then `cp .dev.vars.example .dev.vars` and set `JWT_SECRET`.
2. `npm run build:web && npm run db:migrate:local && npm run db:seed:local`, then `npm run dev:api` → http://localhost:8787.

**Start with your own store instead of the demo**
`npm run db:seed:empty:local` (admin + settings only), sign in, then use **Import** with the *Blank template*, or add
categories and products by hand.

**Add a product with sizes, colours and your cost**
Products → *New product*: name, category, **Selling price**, **Purchase price** (what it costs you), photos. Under
*Variants* use *Create variants quickly* or *Add a variant by hand*; sizes and colours come from the Filters you defined.
A variant can have its own price and purchase price; leave them empty to use the product's.

**Load or update many products from Excel**
Import → download the *Sample store* or *Blank template* → fill it in (include `cost_price` if you want profit on the
Dashboard) → *Check file* → *Import now*. Re-importing updates by name, it does not duplicate.

**Change many prices at once (Admin → Products → Update prices)**
Three ways, one safety step. *Type* in the list (every product and every size/colour that has its own price; a search box narrows it, *Show purchase prices* adds that column). *Change all shown*: increase or decrease the prices shown by a percentage or a number of rupees, rounded to the nearest 1, 5, 10, 50 or 100, always worked out from the price in the store (pressing it again does not stack). *Excel*: **Download Excel** gives a sheet with Price, Price before discount, Purchase price and the Product ID / Variant ID columns (leave those two alone); change the numbers, save as `.xlsx`, **Upload Excel**. An empty cell means "leave it"; type `none` to remove a price before discount or purchase price, or `same` on a variant to use the product's price. Every way ends in **Review and save**: a list of *Now → New* for each change, warnings for a price that more than doubles or falls by more than half, one that is below your purchase price, or a price before discount that is no longer higher than the price (it is cleared), and errors (a fraction, a negative, an unknown product, a "to be announced" product) that stop the save: it is all or nothing. Checking changes nothing and is not logged; a save appears in Admin → Activity as "Updated prices of N products", with the first changes spelled out. A save is limited to 5,000 rows. Code: `api/admin/services/products/priceUpdate.js`, `api/admin/routes/products.js` (`/prices`), `web/src/admin/pages/AdminPrices.jsx`; `npm run test:prices` checks the rules.

**Run a sale, a bundle or a coupon code**
Promotions → *New promotion* → pick *Product sale*, *Variant sale*, *Bundle* or *Whole order* → set the discount and
dates (or "Always on") → optionally a **Code**. Without a code the offer is automatic; with a code the shopper types it in the cart.

**See profit**
Dashboard → **Profit** (sales − purchase prices − discounts). Products without a purchase price are listed so you can fix them.

**Change delivery fees or the WhatsApp number**
Settings. Look and wording (name, colours, home rows, filters panel): Appearance.

**Take payment for an order and move it along**
Orders → open an order → move it to *confirmed*, *shipped*, *delivered* (or *cancelled*; stock is returned). When you pick
*shipped*, enter the courier and tracking number (or choose *Ship without tracking*). Customers get the status emails you
switched on under Email, and the shipped email carries the tracking details.

**See what a customer likes**
Customers → click a person: preferences (size, colour, payment, view), saved items, orders and total spent.

**Move the store between Cloudflare D1 and Postgres**
Set `DATABASE_URL`, then `npm run db:sync:d1-to-pg -- --init` (or `db:sync:pg-to-d1`). See [Syncing D1 and Postgres](#syncing-d1-and-postgres).

**Check that nothing is broken before you deploy**
`npm run e2e:install` once, then `npm run e2e`. See [Browser tests](#browser-tests-e2e).

**Go live**
`wrangler login`, create the D1 database and paste its id into `wrangler.toml`, `npm run db:migrate:remote`,
`npm run db:seed:empty:remote`, `wrangler secret put JWT_SECRET`, `npm run deploy`. Change the admin password.

## Scripts & npm commands
Commit messages and pull request titles must follow Conventional Commits (`feat: add coupons`, `fix(cart): rounding`). `npm install` turns on the `.githooks/commit-msg` hook that checks this on every commit; GitHub checks the PR title the same way.

| Command | What it does |
|---|---|
| `npm run dev` / `dev:api` | Worker + built site on http://localhost:8787 (`dev:web` = hot-reload UI on :5173) |
| `npm run build` / `build:web` | Build the React app into `web/dist` (`build` also builds the Console, into `console/ui/dist`) |
| `npm run build:console` / `dev:console` | Build or run (port 5174) only the Console React app |
| `npm run deploy` | Build and deploy to Cloudflare |
| `npm run db:migrate:local` / `:remote` | Create tables in D1 (safe to repeat) |
| `npm run db:seed:local` / `:remote` | Demo store (100 products) |
| `npm run db:seed:empty:local` / `:remote` | Empty store: admin, settings and built-in filters only |
| `npm run db:pg:apply` | Migration + seed on Postgres (`DATABASE_URL`) |
| `npm run db:sync:d1-to-pg` / `db:sync:pg-to-d1` | Copy all data between local D1 and Postgres (add `--remote` or use `db:sync:remote:*` for the deployed D1) |
| `npm test` | All unit tests (about a minute, no browser). One test: `npm test -- tax` |
| `npm run check` | Format check and lint |
| `npm run test:import -- [file.xlsx] [--dry] [--mode=replace]` | Run an import against `wrangler dev` on :8787 (or `API=http://localhost:8799` for the e2e test server) |
| `npm run xlsx:make` | Rebuild `web/public/sample-store.xlsx` and `blank-template.xlsx` (needs Python + openpyxl) |
| `npm run e2e:install` | One-time download of the test browser (Chromium) |
| `npm run e2e` / `e2e:headed` | Full browser test on a throw-away database (the shop and admin app, then the operator Console); `-- --only=shop,checkout` runs some shop sections |
| `npm run e2e:console` | Only the operator Console browser tests (`tests/e2e/console.mjs`): every screen, who sees what, signing by email, the 6 hour email wait, the emailed code, the store workflow, the caches. It starts its own Console and a stand-in for Resend, so nothing real is touched |
| `npm run e2e:serve` | Same set-up, then leaves the empty test server running on :8799 |
| `npm run profile` | Measures the storefront and admin endpoints: milliseconds, database round trips and size (`-- --budget` fails when one goes over its budget). Run it against `npm run e2e:serve` after importing the workbook and running `node scripts/demo-activity.mjs --again` |
| `npm run audit:calls` | Opens each page in a real browser and fails if the page asks for the same thing twice |
| `npm run test:jazzcash` | Checks the signed JazzCash form and how its signed answers are read (no network) |
| `npm run test:cache` | Checks that the server cache never shows stale data (needs `npm run e2e:serve` for the live part) |
| `npm run console` | The eStore Operations Console: onboard, update, renew and manage customers from a page on this computer |
| `npm run customer` | The same from a guided menu in the terminal (`customer:onboard`, `customer:sub` run the onboarding and subscription commands) |

**Every script explains itself:** run it with `--help` (for example `node scripts/onboard-customer.mjs --help`) to see each option and environment variable. Options that take a value are written with an equals sign, `--months=12`.

## Syncing D1 and Postgres
`scripts/db-sync.mjs` copies every table (users, catalogue, variants, filters, orders, discounts, wishlists...) from one
database to the other, in either direction. It needs `DATABASE_URL` (in `.dev.vars` or the environment) and uses the
normal `pg` driver, so Neon and a plain local Postgres both work. D1 is reached through `wrangler`.

```bash
npm run db:sync:d1-to-pg -- --init            # local D1  -> Postgres, creating the tables first
npm run db:sync:pg-to-d1 -- --merge           # Postgres  -> local D1, adding/updating rows, keeping the rest
npm run db:sync:remote:d1-to-pg -- --dry      # deployed D1 -> Postgres: only show what would be copied
```
| Option | Meaning |
|---|---|
| `--remote` | Use the deployed D1 database (default: the local one used by `wrangler dev`) |
| `--merge` | Add and update rows by id, keep rows that exist only in the target. Default is **replace**: target tables are emptied first, so the target ends up identical to the source |
| `--init` | Bring the target's tables up to date first (runs the waiting migrations in `db/migrations`) |
| `--skip=a,b` | Leave tables out, e.g. `--skip=email_log,orders` |
| `--dry` | Print the row counts and stop |
| `--yes` | No confirmation question (for scripts) |

It prints the source rows and the target's current rows, then asks you to type `yes`. Postgres is written in one
transaction (all or nothing); D1 is written from one SQL file. Back up first when the target holds real data
(`wrangler d1 export moonloom --remote --output backup.sql`). After switching `DB_DRIVER`, log in again if you changed `JWT_SECRET`.

## The Console audit trail

Console → Activity has two tabs for owners and admins. **Tasks** lists the jobs that ran (updates, roll backs, new stores). **Audit trail** lists every change anyone made in the Console (settings, team, contracts, invoices, approvals, store changes), plus refused tries, with the person, role, time and address. Sales partners see only their own tasks. Looking at pages is not recorded. A store's own record of what its staff did is separate: Admin → Activity in that store. The Console has one table (`records`, split by kind); the trail is kind `audit`.

## The website (estoreops.app)

The public site lives in `site/`: plain HTML and CSS in `site/public`, no framework and no scripts, served by a tiny Worker (`site/worker.js`) that also redirects `www` to the bare domain and sends `/console` to your Console.

    npm run site:dev                         # preview at http://localhost:8787
    npm run site:deploy -- --no-domain       # publish on a workers.dev address first, to look at it
    npm run site:deploy                      # publish to estoreops.app and www.estoreops.app

- **The domain must be a site in your Cloudflare account** (Websites, then Add a domain, and point the registrar's name servers at Cloudflare). The deploy then creates the DNS records and certificates itself. If it cannot attach the domain it says so; use `--no-domain` meanwhile.
- **The Console links** ("Start your free month" opens the Console's sign-in page already on "Create a free account", by adding `#signup`; "Sign in", "Partner sign-in", `/console`) goes to the address of the Console you put online from this computer (`cloud:console-sync`). Override with `--console-url=https://console.estoreops.app`, `SITE_CONSOLE_URL`, or `consoleUrl` in `site/site.config.json`.
- **Contact email** is `contactEmail` in `site/site.config.json` (`support@estoreops.app`; or `--email=`). Make sure that mailbox exists.
- **Facebook and Instagram** are `facebookUrl` and `instagramUrl` in `site/site.config.json` (`facebook.com/estoreops.app`, `instagram.com/estoreops.app`).
- **Pages:** the home page and one page each for pharmacies, grocery, fashion and electronics (`site/public/*.html`, each with its own title, description, canonical address, social-share card and structured data for search engines). The header, footer and shared `<head>` parts are in `site/partials` and are put into every page as `{{>header}}`, `{{>footer}}` and `{{>head}}`. The build writes `sitemap.xml` (every page, with the build date) and `robots.txt`.
- To change the words, edit the page in `site/public`; the look is `style.css`. `{{CONSOLE_URL}}`, `{{EMAIL}}`, `{{SITE_URL}}`, `{{FACEBOOK_URL}}`, `{{INSTAGRAM_URL}}` and `{{YEAR}}` are filled in at build time. The share picture is `og.png` (1200 x 630).

## Subscriptions (selling Moonloom as a service)
Each customer gets **their own deployment and their own database**. Time-limited access is a single row in that database
(`subscription` table), changed only by the Console and the scripts below, never by the app. There is no automatic renewal:
you extend it by hand when they pay. No row = no limit, so your own development store is never locked.

### The eStore Operations Console (easiest: for a non-technical deployer)
```bash
npm run console          # opens a page on THIS computer (http://127.0.0.1:4780)
```
**Console settings file:** `console/console.config.json` sets how often the page checks for news in the background (running tasks every 5 seconds, store log, approvals, contracts, sign-in check), in milliseconds, 1000 or more. Edit it and reload the page; online, redeploy the Console.

Everything is a button, in plain language, and every customer is found by **store name**. Each store's subscription is drawn as a
**moon**: full with 90+ days left, thinner as the end nears, dark once it has ended (shown in the sidebar, the list and on the store's page).

**Faster ways around:** press **Ctrl K** (⌘ K on a Mac) and type what you want, for example `renew blue` or `update acme`, or a store name
to jump to it. Press **/** on the Overview to search. The Overview opens with **Needs attention** (ended or ending soon, older version,
missing address) with a one-click action on each, above the list of all stores (search, filter, sort).



| Page | What you can do |
|---|---|
| **Overview** | All customers at a glance: store name, "● 31 days left" / "○ Expired", Live or Practice, "Needs update", links to open the store and its admin. "Update all stores" publishes the newest version to everyone. |
| **Add a store** | Store name, admin email, first period (3/6/12/24 months), the kind of store (look), where it runs (Live on Cloudflare, Live with Postgres, or Practice on this computer), your support contact. It creates the database, admin account, subscription and wrangler file, and publishes. At the end it shows the admin login **once** (Copy button). |
| **A store → Manage** | Tabs: Subscription, Updates, Access and support, Address. **Renew** (+1/3/6/12 months, with the new end date shown before you confirm), set an exact end date, **switch off now**, history of every change, **Update this store** (database update + latest version + publish), update the database only, **make a new admin password**, the support contact that customer sees, the store's web address. |
| **Side by side** | The shop and its admin next to each other in one window, for any store, local or live (see below). |
| **Setup** | Checks Node, the installed files and the Cloudflare login (with a **Connect Cloudflare** button), and holds your defaults (support contact, time zone). |

**Settings that differ per store (the Environment tab).** Open a store → **Environment**. Each store has its own values for the email
key, the address used in emails, the security switches (protect admin changes, protect orders, orders per person per hour, extra shop
addresses, checkout CAPTCHA) and any custom setting. Plain settings are written into that store's `wrangler.<id>.toml`; keys and
passwords are sent to Cloudflare as secrets and are **never shown again** (you see "Set", and can replace or remove them). A
live store is published again when a plain setting changes (secrets are live straight away); a practice store reads them next time it
starts, and is restarted for you if it is running. Tick **Do the same for every store** to apply one change to all customers. The same
from the terminal: `node scripts/customer.mjs env "Acme" [set NAME VALUE [--secret] | unset NAME]`. A private copy is kept in
`customers/<id>.env.json` (git-ignored).

**Moving a practice store to live.** Open the practice store → **Make it live** (also on its Updates tab, in Ctrl K, or
`node scripts/customer.mjs go-live "Acme"`). Moonloom creates the store's database and photo storage on Cloudflare, copies
**everything** (products, uploaded photos, orders, customers, settings, the admin account with the same password, the subscription),
checks every table's row count matches, sends the store's settings and keys, publishes it, and **retires the practice copy**: it
stays on this computer untouched (`customers/<id>.practice.toml` keeps its old settings) but is no longer used. If anything fails
before the copy is verified, the practice store is exactly as it was and you can try again. Cloudflare must be connected (Setup).
**D1 or Postgres.** Make it live asks where the live data should be kept. **Cloudflare D1** is the simplest (nothing to prepare).
**Postgres** keeps the data in your own database (for example Neon): create an empty database first and paste its connection string.
The copy runs as one all-or-nothing transaction, then every row is read back and compared; the store is published to Cloudflare
with the connection string saved as a secret (`DATABASE_URL`). Anything already in that Postgres database is replaced, so use a new one.
From a terminal: `node scripts/customer.mjs go-live "Acme" --to=pg --database-url=postgres://user:password@host/db` (leave out `--to` and it asks).
The copy logic is checked against local D1 and local Postgres databases; the Cloudflare steps themselves need a real account to try.

**Postgres on Neon, created for you.** In **Setup → Your Postgres on Neon**, save a project name and a Neon API key (Neon console →
Account settings → API keys). After that, whenever a store should use Postgres (Add a store, or Make it live) choose **Create it on Neon for
me**: the Console creates the project the first time (or reuses one with that name), makes a database named after the store inside it,
sets up the tables (or copies the practice data across), saves the connection string as the store's `DATABASE_URL` secret, and publishes.
All stores share the one project, each with its own database. A retry reuses the database it already made. A database of that name
that this store did not create is never overwritten. CLI: `node scripts/customer.mjs go-live "Acme" --to=pg --neon`.

**Own address and human verification (Turnstile).** In **Setup → Your domain**, save a domain you own (it must be in your Cloudflare
account) and a Cloudflare access token (My Profile → API Tokens → Create Token → custom, permissions *Account · Turnstile · Edit* and
*Zone · Zone · Read*). Then on a live store open **Address → Own address and human verification** (or tick it when adding a store).
One press does all of it: attaches `storename.yourdomain.com` to the shop (Cloudflare adds the DNS record and certificate when
publishing), creates a **separate Turnstile widget for that store**, saves its site key and secret in the store's Environment,
sets the email link address, and publishes. The old `workers.dev` address keeps working. Run it again to change the name.
CLI: `node scripts/customer.mjs address "Acme" --sub=shop`. The token stays in the console's own database and is never shown again.

**A customer's own domain (shop.theirbrand.com).** On a live store open **Address → Customer's own domain**, type the name and press **Add domain**. This uses Cloudflare for SaaS: in Cloudflare switch it on once for the domain saved in Setup (the domain → SSL/TLS → Custom Hostnames; the first 100 names are free) and give the saved token *Zone · SSL and Certificates · Edit* and *Zone · DNS · Edit* next to *Workers Routes · Edit*. The Console then makes a shared target name `shops.<your domain>`, adds the customer's name with a free certificate, and sends it to that store's Worker. The panel shows the one record the customer must add (a CNAME to the target; a main domain such as `acme.pk` or `acme.com.pk` gets a warning, because most DNS providers cannot CNAME there, and the advice to use `www`). **Email these steps** sends them to the store owner. **Check now** asks Cloudflare, and the Console asks again every half hour for a week (only while the Console is running; the online Console always is). When the name and certificate are active the store is switched to it (its links, emails and human check use the new name; the first address keeps working) and the owner is emailed once. **Remove** undoes it. Check also repairs the route if a later publish removed it. Not yet tried against a real Cloudflare account.

**Marketing (ads run for the store).** Owners open **Admin → Marketing** and press *Ask for ads*: what the ads are for (more orders, an offer, something new), what to promote (the store, one product or one promotion), where (Facebook, Instagram, TikTok), the ad budget (5,000 to 500,000) and 7, 14 or 30 days. The screen shows the price: the ad budget plus the service fee, 20% unless the store has `MARKETING_FEE_PERCENT` in its Environment. Up to three requests can be open; the owner can take one back until it is invoiced. Nothing is automatic after that, by design. In the Console the store's **Marketing** tab (and a line in "Needs attention" when a request waits) walks you through it: **Send invoice** (one invoice for the total, no renewal, emailed to the owner), **Payment received** (or mark the invoice paid in Billing and it moves on by itself), **Ads started** (emails the owner), **Finish with results** (spent, people reached, visits, orders, sales; emailed to the owner and shown on their page). Each open request comes with a ready campaign: the ad tool to use (Meta Ads Manager for Facebook and Instagram together, TikTok Ads Manager), objective, daily budget, audience, the link with tracking (`utm_campaign=ml-…`), two ad texts and the rules for moving money to the better ad. **Copy the whole campaign** puts it on the clipboard. The ad tools do not report to the store, so the orders shown while ads run are all the store's orders since the start, not only those from ads. Older stores need the update and "Update database" (migration 0019) first.

**Running several stores on this computer.** Practice stores can run all at once, each on its own address (`http://localhost:8801`,
`8802`, …) with its own local database. Press **▶ Start on this computer** on a store card (the first start also prepares the
database and builds the shop). **■ Stop** ends one, **■ Stop all local stores** ends them all, and closing the Console stops
everything. Live stores are not started here: they already run on Cloudflare.

**Deleting a store (clean-up).** On a store page choose **Delete store…** (or `node scripts/customer.mjs delete "Acme"`). It lists exactly what
will go, and you must type the store name. It then deletes everything made for the store: the practice database and photos on this
computer; or, for a live store, its Cloudflare database, photo storage, published shop (Worker) and Turnstile widget, plus its Neon
database if the Console created it; then the store's settings, keys and files. Invoices and receipts stay in Billing as your records. A
step that fails is reported and the store stays in the list so you can fix the cause and press Delete again; *Remove from this list
anyway* forgets it regardless. Your own Postgres database (one you pasted) is never touched. Practice data is emptied; the empty
database file is left in `.wrangler/` (delete that folder to remove it too).

**Seeing what a local store does (logs).** Press **Log** on a store page: every API call, warning and error (with the page that caused
it and a stack trace) appears live, with an *errors only* filter and a Copy button. The same lines are printed in the window where the
Console runs, prefixed with the store's name, and the log of a store that stopped is kept so you can see why.

**Side by side (shopper + admin at the same time).** Open it from a store card (`◫ Side by side`) or the top menu. The left pane is
the shop as a customer sees it, the right pane is that store's admin. Each pane keeps its **own sign-in**, so you can be a
shopper on the left and the admin on the right at once: place an order on the left and watch it arrive on the right. Buttons:
Side by side / Shopper only / Admin only, **📱 Phone width** for the shopper side, Reload, and **⧉ Own windows** (opens each pane in
its own window, still with separate sign-ins, for when a pane stays blank). It works the same for a **live** store (it uses the
store's web address) and for a store running here. For a live store the admin login is the one the customer has; use **Make a
new admin password** on the Manage page if you need one. Behind the scenes a pane is a window or frame whose name starts with
`ml-pane-`; the app keeps that pane's sign-in under its own storage key.

Long jobs show a live log in the corner. One task runs at a time per store. The Console only listens on your computer (127.0.0.1) and
needs the key in the link it prints, so no other program or website can use it. Customer details live in `customers/` and
`wrangler.<id>.toml` (git-ignored: keep them safe; they contain database ids). A Postgres connection string is kept in
`customers/<id>.secret` and never shown again.

**Windows.** The Console and the scripts run on Windows 10/11 (and macOS, Linux). Install Node.js 20 or newer from nodejs.org, open the folder in
PowerShell or Command Prompt, and run `npm run setup` (it installs both parts; always run it on the Windows machine itself: do not copy a
`node_modules` folder from another computer, delete it if it came along). Then `npm run console`. If something fails, run
`npm run console` again with `set DEBUG=1` (Command Prompt) or `$env:DEBUG=1` (PowerShell) first and send the message that appears.

**What the deployer needs once:** Node.js, `npm install && npm --prefix web install`, a Cloudflare account, then Setup → Connect Cloudflare.
**Updating the app for everyone:** put the new Moonloom files in the folder, open the Console, press **Update all stores**.

### Commands (same engine, by store name)
Run any of them with `--help` for every option. A store name can be partial: `acme`, `"Acme Traders"`, `trad`.
```bash
npm run customer                                    # guided menu: list, onboard, renew, update, reset password, setup
node scripts/onboard-customer.mjs                   # guided questions (or pass --name --admin-email --months=12 --remote ...)
node scripts/customer.mjs list
node scripts/customer.mjs update "Acme"             # database update + publish the latest version
node scripts/customer.mjs update-all
node scripts/customer.mjs reset-password "Acme"
node scripts/subscription.mjs extend "Acme" --months=12 --note="paid, bank transfer"   # adds to the current end (or from today if over)
node scripts/subscription.mjs set "Acme" --until=2027-06-30        # an exact date means the END of that day (--tz, default +05:00)
node scripts/subscription.mjs expire "Acme"                        # switch them off now
node scripts/subscription.mjs support "Acme" --support-email=help@you.com --support-phone="+92 300 0000000"
node scripts/subscription.mjs status|history "Acme"
```
Live stores ask you to confirm; `--yes` skips it and `--dry` only shows the change. Defaults for your support contact can also be
set once in `.dev.vars` (`SUPPORT_NAME`, `SUPPORT_EMAIL`, `SUPPORT_PHONE`, `SUPPORT_WHATSAPP`, `SUPPORT_HOURS`).
A change applies on the next request, with no redeploy.

### What the customer sees
- **Admin, always:** "Valid until …" in the top bar and the left menu. From 14 days before the end, a notice with your support contact (amber, red in the last 3 days).
- **After it ends, admin:** cannot sign in. The login page says the subscription has ended, shows when it did, and lists your email / phone / WhatsApp / hours. Anyone already signed in is signed out with the same explanation.
- **After it ends, shoppers:** a branded "We'll be right back" page on every store address, with a "Check again" button and a check every minute so it reopens by itself after renewal. It never mentions a subscription. The store's public API answers 503 and the real reason is only ever given to an admin. Nothing is deleted.
- Enforcement is on the server (every API request), not just in the browser.

### Estimated cost when adding a store (Console → Add a store → Limits)
The Limits step shows what the store should cost on Cloudflare each month, from its limits (products, requests per day) and three guesses you can change: visitors a day, orders a day and photos per product. It shows two figures: what the store *adds* to your bill at Cloudflare's list prices once your account's free allowances are used up, and the total if it were your *only* store (including the $5 Workers plan that all stores share). A daily request limit caps the estimate. The per-visit usage numbers are assumptions kept in `console/server/lib/cfestimate.mjs`, with the prices (checked 27 Nov 2026); both can be adjusted. It is an estimate: the real amount is in Cloudflare → Billing, and the card under Billing shows the actual charges so far.

### Cloudflare costs (Console → Billing, owners and admins)
Billing shows what Cloudflare has charged this account since the Console was first put online (or the first store was set up), by month and service. It uses Cloudflare's billable-usage API, which is in beta and only some accounts have it, and the access token needs **Billing: Read**. If Cloudflare refuses, the card says why; the Billing page of the Cloudflare dashboard is always the exact figure. Not tested against a live account.

### Owners, admins and sales partners (Console → Sales partners, Approvals, Agreements)
The online Console has three kinds of people.
- **Owner** (the login made by `cloud:console-sync`) and **admins** (`npm run cloud:admins -- add --email=… --role=admin`): full access, and they approve what sales partners ask for.
- **Sales partners** (not team members; Console → **Sales partners** → Add a sales partner, or `cloud:admins -- add --role=partner`): can look at stores but cannot see secrets, Setup, the team or the agreement (they see **Billing** only for stores they set up themselves, read-only), and cannot delete a store. Anything else they do becomes a **request** under *My requests*. It happens only when **every admin** has approved it (the owner is not asked; if the Console has no admin yet, the owner approves; someone added later must approve too); **one rejection stops it**. The approved action then runs as the manager, and the task log says who asked and who approved. If the store is busy when the last approval arrives, the request waits and an owner or admin presses **Run now**.
- **Activity** (Console → Activity; *My activity* for sales partners): every task run from the Console (update, roll back, new store, payment…) with the store, who ran it (and who approved it, for a sales partner's request), when, the result and the log. Open one to read or copy the log. The newest 500 are kept. The store's own Activity page (Admin → Activity) names the person for updates and roll backs.
- **Agreement and contract wording** is written in a formatted-text editor: headings, bold, italic, underline, lists, quotes, alignment, lines and tables, plus buttons that insert the store name, your company, the sales partner and the date. Pasted text is cleaned to those formats. Older plain-text wording still works. Copy and Download give a plain-text version.
- **Free accounts (people who make their own store):** the sign-in page has "Create a free account". The person gives an email and a password, confirms the emailed code, and lands on a page of their own (not the Console): one store, made with a name and a starting look, no approval and no contract. A free store gets 100 products, 5 variants per product, 5 categories and 2 promotions, and none of the extras (couriers, branches, team logins). They see only their own store and an activity list written in plain words (no technical log; names of the services that run the platform are replaced). More than one store, or more limits, is a request to you: raise the limits on the store's Limits panel (there is a new **Variants per product** field) or make another store for them. Owners and admins see these stores in the Console like any other. Run `npm run cloud:console-sync` again once to add the members table, and give it the keys of a Cloudflare Turnstile widget (`--turnstile-site-key=… --turnstile-secret=…`, made at dash.cloudflare.com → Turnstile, with the Console's address as the hostname): without them the sign-up button is not shown. Every try is checked by Turnstile, a hidden field that only a bot fills in, and a form sent in under a second and a half. **Console → Sign-ups** lists every try (newest 300) with the result, email, network address, country and provider, so you can see who is a bot and which networks keep coming back. There is no cap on accounts; one network may make at most 20 accounts a day as a backstop, and `SELF_SIGNUP=off` on the sign-in Worker closes sign-up. A free store's address is still its platform address; only the Console's wording is neutral. The store is a one-month trial: the period is fixed at one month when it is made, and the person cannot change it (their Console page has no such control). They see the end date and days left, with how to contact support to keep the store. Only your own team can extend it, from the store's Subscription tab.
- **Passwords:** a new admin or sales partner, and anyone whose password was reset (Sales partners → Reset password, or `cloud:admins -- add` again), is shown a *Choose your password* page after the email code and cannot use the Console until they set their own (12+ characters, different from the one given). Anyone can change theirs later from **Change password** at the bottom of the sidebar; that signs out their other devices. The owner changes theirs with `npm run cloud:console-sync`. Run `cloud:console-sync` once to apply migration 0003 and redeploy the Worker; everyone signs in again once.
- **Signing is done by email, never inside the Console.** Agreements, store contracts and changes of sales partner are legal documents, so each signer gets an email with the whole text and a link that works once for 48 hours. The link opens a plain page (no Console sign-in) that shows the text again; the signer types their full name and presses *I agree and sign*. Opening the link signs nothing (mail programs often open links to check them). The signature is recorded with the email address the link was sent to, the time, the internet address and browser, the text's fingerprint and "by email link", and a signed copy is emailed to the signer and to your business email. Only a fingerprint of the link is kept, so a copy of the database cannot be used to sign. Sending again replaces the older link; a link for a text that was edited since cannot sign the new text. It needs email set up (Setup → Billing and emails) and the **online Console**, because the signer opens the link on their own computer; a Console running only on your computer cannot send signing links unless `CONSOLE_PUBLIC_URL` points to an address people can reach. I am not a lawyer: ask yours whether this satisfies the Electronic Transactions Ordinance, 2002 for your contracts.
- **First sign-in:** adding a sales partner emails them the agreement straight away (the Team screen says if that failed, and *Email agreement* sends it again). Until they sign it they see a page that explains this and has *Email me the agreement* and *I have signed: continue*. *I do not accept* signs them out. **Agreements** shows every answer (accepted or declined) with the exact text, version, time, address and how it was signed; open one to copy, download or print it. Editing the text makes a new version that every manager must sign again (email them again from the Team screen); old signatures stay. The built-in text is a template: have a lawyer review it.
- **Commission and who gets it** (Contracts, Commissions). The contract details have a *Commission* part: the commission on sales (%), the **company's monthly cost** of running the store (not written in the contract) and the **share** (%) for whoever brought the store in. Every contract and the list of stores without one show **Brought in by**: a sales partner, an admin, or the company. For each month, the **Commissions** page (under Money and contracts) works out the commission on what each store **paid us** that month (its invoices marked paid, by the day the payment was received; they are in the Console's own database, so no store is asked for anything), takes the company cost off first, gives the introducer their share of what is left and the company keeps the rest. It shows the totals, **Who gets what**, and every store's figures. If the commission does not cover the cost, nobody is paid and the company bears the gap. Admins see every store they may see; a sales partner sees only their own share, never the company cost. An invoice that is not paid yet is not counted. Contracts made before this have no share and no cost, so the company keeps all of their commission until a new contract is made.
- **Store contracts** (Console → **Contracts**): each store gets a contract when it is set up (or press *Make the contract* for older stores). It must be signed, from the email link with a typed name, by **every owner and admin** and by the **sales partner who brought the store**; the sales partner sees only their own stores' contracts. The standard wording says what the admins and the sales partner agree to for the store; change it with *Edit the contract*. Besides `{store}`, `{company}`, `{sales_partner}` and `{date}`, these fields are filled in from the contract details form (side panel): `{owner_name}`, `{owner_phone}`, `{owner_id}` (CNIC or NTN), `{owner_address}`, `{package}`, `{monthly_charge}`, `{commission}`, `{start_date}`, `{trial}`, `{end_date}`. The form takes the owner's details, a package of items (rate times quantity, summed into the monthly charge), the commission on sales, and the timeline (start, optional trial days, optional end). The values are kept with the contract (`terms`) and cannot change after signing. I am not a lawyer: have yours review the wording. A contract keeps the text it was made with; Only owners and admins can edit the wording; sales partners cannot. **Once every party has signed, that contract is fixed for good**: nobody, not even an admin, can change or replace it (until then it can still be replaced with *Remake from the standard wording*). A contract is **in force** while the store exists, is switched on and has no unpaid invoice; it shows *Not in force* when the store's subscription has ended or an invoice that was sent is unpaid (and is in force again once paid), and *Ended* for good when the store is deleted (the contract stays on record). Nothing is blocked while a contract is unsigned. Making a contract (or starting a handover) emails every signer; *Email me the contract to sign* and, for admins, *Email everyone who has not signed* send the links again.
- **One task per store:** two stores can be updated at the same time; the same store, or a task for everything (update all, save settings for all), waits.
- Sales partners are checked on the server, not just hidden in the page. Before your first sales partner, run `npm run cloud:console-sync` so the sign-in gate knows about roles (the Sales partners screen refuses to add one until it does).

### Test data generator (Console → a store → Test data)

For debugging: fills a store with realistic data for **every feature it has**, and hands back the logins so you can sign in as each kind of person and reproduce a problem.

- **It matches the kind of shop.** A clothing store gets pajamas and robes, electronics get phones and chargers, a grocery gets rice and milk, a store with prescriptions on gets medicines (some prescription-only). The kind is picked from the store's look. Categories, the filter, promotion names and variant options (sizes, colours, packs) all follow it.
- **It respects the store's limits.** Product, category and promotion limits (minus what is already there) and the branch, cashier and warehouse caps cap what it makes. The preview shows "Limit allows N" next to anything cut down. Add-ons that are switched off are left out, with the reason.
- **You pick the kind of store (a dropdown, set to the store's own look by default) and answer five questions, in a two-column table** (question on the left, your answer on the right): how many products, how many variants each product can have (a range such as 2 to 5, so products get a mix from 1 to 10), how many online orders, how many shopper accounts, and how many till sales. Everything else (branches, warehouses, cashiers, pharmacists, categories, promotions) comes from how the store was set up, and is shown under "Taken from the store setup". There is a hard system maximum (for example 5,000 products and 5,000 orders in one run), lowered further by the store's own limits. Ask for more and it makes the maximum and says why.
- **Stock is made properly** (`scripts/gen/stock.mjs`). It is scaled to the orders and till sales you ask for and handed out across every product. It goes in the way the store allows: typed per branch, or by receipts in small batches when warehouses are on. It makes the awkward cases too: items nearly out (kept in one place only), a branch that has none of an item, two batches of a dated product (one expiring soon), minimum levels, a stock count with corrections, and warehouse reserves with a transfer and a write-off. Products the store already had are topped up if they are short. Each product gets a small picture.
- **Full limits do not stop it.** If the branch, cashier or warehouse limit is already used up, it uses the ones the store has (existing cashiers get the shown password) instead of skipping the till, and a branch that lacks an item is skipped for that order.
- **It touches each feature:** categories, filters, products (with a sold-out and a hidden one), promotions and coupons, shopper accounts (address, wishlist), branches with stock and manager logins, warehouses with staff logins, a delivery, a transfer and a write-off, loyalty points, orders in every state (delivered, shipped, confirmed, pending, cancelled, coupon, guest, a return), cashiers with shifts, cash/card sales, discounts, a refund, a held cart and a closed shift, and prescriptions (approved, refused, waiting) with pharmacist logins.
- **Live progress.** The drawer lists each step and ticks it off as it runs; a technical log sits underneath.
- **Results.** A table of logins (who, email, password, where to sign in) with "Copy all logins", plus counts and anything it could not do. The last run stays on the tab until you refresh the page.
- **Everything is marked.** Names carry `(gen abcd)` or `(abcd)` and emails end `@moonloom-gen.example`, so generated data is easy to find and tell apart.
- **To get in, it makes a new admin password** for the store (the old one stops working). On a **live** store you must type its name first.

Add a new kind of shop with one file in `scripts/gen/profiles/` (copy `fashion.mjs`) and a line in `profiles/index.mjs`. Add a new feature with one function in `scripts/gen/steps.mjs` and an entry in `FEATURES` in `plan.mjs`. `npm run test:generator` checks the plan, limits and every catalogue; the `generator` section of the browser tests runs it against a real store.

### Billing your customers (Console → Billing)

Manual invoicing for the person who runs Moonloom; payments happen outside the app. Setup → *Billing and emails* holds your business
name, the address invoices are sent from, how customers pay you, and a Resend API key. Then, per customer:
1. *Billing* shows stores that end within 30 days and have no invoice (*Needs an invoice*) and invoices waiting for payment.
2. *New invoice*: pick the store, amount and period, then *Email invoice*. The customer pays and sends proof.
3. Once the money is in your account press *Payment received…*: date, method, reference. Optionally renew the store by the
   invoiced months in the same step, and email the **receipt** (RCT-0001…). Invoices and receipts can be printed or saved as PDF.

Everything is kept in the console's own database (on your computer: `customers/console.db`), never in a customer's database. To test emails without Resend, set
`RESEND_API_BASE` to a mock server.

## Contracts before a store is built

When an admin or a sales partner adds a store, nothing is built yet. "Set up this store" checks the request, makes the contract and emails every signer. The request waits (Contracts shows the store as "not set up yet"). When the last person signs, the set-up starts by itself and the login details are emailed to the person who asked, because nobody is watching the screen and the password is shown only once. The owner's own stores need no contract and start at once. An admin, or the person who asked, can withdraw a waiting store; nothing was built, so nothing is left behind. If the build fails after signing, the contract is ended with the reason.

The saved request (including any database address typed in) is kept in the Console database until the set-up starts or is withdrawn.

Signing emails are limited: the same person is not emailed the same text again for 6 hours (a changed or replaced contract counts as new). The contract screen lists everyone who has to sign with who has signed and when, who is pending and when each was last emailed, and an admin can email any pending person once their 6 hours have passed. The signed copy email shows the same picture.

## Caches (Console → Caches, owners and admins only)

Shows what is remembered and lets you make it forget. Sales partners cannot open it.
- **The Console's own memory:** the status it remembered for each store (asking a live database takes seconds). *Forget* per store or *Forget all*.
- **A store's caches** (pick the store): its **data version**, its **product index** (large-shop mode) and its **shared cache** (Workers KV: search answers and filter counts), listing the first 200 stored answers with their names and expiry.
  - **Invalidate everything** raises the store's data version. Every running copy of the shop drops its remembered lists at its next request, old shared-cache answers are never asked for again, and the product index rebuilds. No data is lost.
  - **Delete chosen** and **Empty it** remove answers from the shared cache (needs Cloudflare connected, with a token that has *Workers KV Storage: Edit*).
  - The lists the shop keeps inside each running copy (catalogue, settings, deals) belong to that copy, so they cannot be listed here; the data version is how they are cleared. Cloudflare's own copies of photos at the edge are not touched (a photo's name never changes, so they do not go stale).
- Every invalidation is written to the audit trail.

## Workflow of a requested store (Approvals / My requests)

Every request to set up a new store has a **Show workflow** button. It opens a flow chart in the side panel: Requested → Approved by the admins → Contract signed → Store built → Live. Each box shows its state (done, in progress, not yet, stopped) and the people in it: who approved or is still to approve, who has signed the contract and who is still pending (with when they were last emailed), whether the build is running, and whether the store is live and until when. A rejected request stops at the approval box; a failed build stops at "Store built". Admins see it for every request; a sales partner sees it for their own.

## Stores an admin brings in belong to the admins of that moment

When an **admin** (not the owner, not a sales partner) brings in a store, the store belongs to the admins there were at that moment, the circle, and to the owner. The circle is kept on the store's contract.

- **Later admins do not see it.** An admin added after that does not see the store, its contract, its invoices, its requests or its activity, and is not asked to sign its contract or a handover of it. If a store brought in by an admin was alone in its circle (no other admin then), only that admin and the owner have it.
- **Invoices follow the store.** They are hidden, and cannot be made, sent, voided or marked paid, by an admin outside the circle. Totals on the Billing screen leave them out too.
- **Inviting another admin.** Only the admin the store belongs to (or the owner) can use **Invite another admin** in the store's contract panel. The invited admin sees the invitation at the top of Contracts and chooses Accept or Decline. When they accept they join the circle: they see the store and its invoices and must sign its contract (the contract shows as waiting for them). The inviter can take an invitation back. The previous admins keep the store.
- **Not covered:** stores brought in before this change have no circle, so every admin still sees them. If every admin of a circle is later removed, nobody is asked to sign and only the owner sees the store. The invitation is emailed only when email is set up; it is always in the Console. Tested with the Console browser suite and `tests/unit/circle.test.mjs`, not with real email.

## Workflow of a handover (Contracts)

The contract panel's **Hand over** section has a **Show workflow** button, and every finished handover in its history has one too. It opens a flow chart in the side panel: Handover proposed → Partner giving the store up agrees → Partner taking the store agrees → Admins sign → Store changes hands. It covers both cases:

- **The partner giving the store up is still in the system:** their box lists them with when they were emailed, and turns done when they sign from the email link.
- **They have left:** they cannot sign, so the box says an admin must attach the email in which they agree. Once attached, it turns done and shows the date of that email and who attached it.

Only admins and the sales partner of that store can open it.

## A code by email before risky store actions

Adding a store, updating one (or all), **switching one off, deleting one and changing its settings (environment)** are two steps, for everyone including the owner. The first press makes the Console email a 6-digit code to the signed-in person; a panel asks for it; only then does the action start. The code works once, for 10 minutes, for exactly that request (same action, same store, same entries), and 5 wrong tries cancel it. So someone who gets hold of a session, key or token still cannot add or change a store without access to that person's mailbox. It needs email set up (Setup → Billing and emails): until then these actions are refused with a message saying so. The command line (`npm run onboard`, `customer update`) is not behind this: whoever can run commands on your computer already holds your Cloudflare token. To add more actions to the check, extend `GUARDED` in `console/server/lib/stepup.mjs`. Tests switch it off with `MOONLOOM_STEPUP=off`.

## Pictures typed as web addresses

An admin can give a picture as an upload or as a web address. An upload goes to the store's R2 bucket and is served from `/api/media/...` (or from the bucket's own address, see `MEDIA_PUBLIC_URL`, so Cloudflare's cache serves it). A web address used to stay as typed, so the shop loaded the picture from somebody else's server. Now, when a product, category or the store's look (logo, home slides, banners) is saved, every `https` picture address is **copied into R2** and the saved link becomes `/api/media/...`. A picture that cannot be copied (the site is down, the file is not a JPG, PNG or WebP, it is over 5 MB, or the address is private or local) is kept as typed, and the save answers with `imagesNotCopied` (the screens do not show this yet). Only public `https` addresses are fetched (no IP numbers, no local names, no logins in the address, redirects checked at every step, 8 seconds, the file's first bytes must say it is a picture). Without an R2 bucket nothing changes. For pictures already saved as addresses, `POST /api/admin/migrate/images` with `{ "all": true }` copies them a few at a time (6 products per call, five downloads at once, each address downloaded once; the Import screen shows the progress in a side panel; the old Shopify screen only does Shopify's pictures; there is no button for "all" yet). Admin lists use the same image address as the shop; the database always keeps `/api/media/...` (the image address in anything an admin saves or imports is turned back into `/api/media/` before it is stored).

**Excel import.** Pictures given as web addresses in an import file (products, categories, the store's look) are copied into R2 the same way, when the store has R2. One import copies at most 40 different pictures by default (the same address in many rows counts once). That is the safe number for the Workers Free plan, which allows 50 outside requests per call. On **Workers Paid** (10,000 per call) set `IMPORT_PICTURE_LIMIT` in the store's `[vars]` (for example `"2000"`, at most 5000) and one import copies them all. Pictures that fail, or come after the limit, stay as typed and the import answers with a warning and `pictures: { copied, left }`; copy those with `POST /api/admin/migrate/images` `{ "all": true }`. A dry run (`?dry=1`) copies nothing. Covered by `tests/unit/importpictures.test.mjs` with a pretend bucket, not tried against real R2.

## Store limits (products, categories, promotions)

Every store has a cap on how many **products**, **categories** and **promotions** it may hold. The limits are required when a store is set up and can be changed later only by you, the operator.

- **Set up:** the Console wizard (step "Limits", with Starter / Growth / Unlimited quick fills), or `--max-products`, `--max-categories`, `--max-promotions` on `onboard-customer.mjs`. Use `0` or `unlimited` for no cap.
- **Change later:** Console store page, "Store limits" card, "Change limits", or `node scripts/customer.mjs limits <slug> [--max-products=N ...]`. Lowering a limit never deletes anything; the store just cannot add more until it is under the cap.
- **Enforcement is server-side** in the Worker on every create path: admin screens, the admin API and Excel import. A hand-made API request gets HTTP 403 with `details.code = "limit_reached"`. Import counts only new rows (replace mode counts the existing ones as removed) and refuses the whole file if it would go over. Updating existing items is never blocked.
- **Tamper-proof:** limits live in the `store_limits` table, which no API route can write. Only the operator scripts write it. Counts are read from the database, and a concurrent-request race is closed by a check after insert that undoes the extra item.
- **Existing stores:** with no `store_limits` row a store is unlimited. Run "Update" on older stores so the table exists, or just set limits from the Console (it creates the table).

## Branches (physical stores)

For businesses with real shops (a pharmacy chain, for example): an order goes to the **nearest branch**. It is an optional mode. A purely online store never sees it: nothing changes in checkout, stock, emails or the admin.

**Switch it on (service owner only, like store limits).** In the Console open the customer, then the **Branches** card (or tick it in the new-customer wizard, step "Modules"). From the terminal:

```bash
npm run customer -- branches <store> --on --max=5     # switch on, plan allows 5 branches (0 = no limit)
npm run customer -- branches <store> --off             # back to online-only (branch data is kept)
npm run onboard-customer -- ... --branches --max-branches=5
```

The shop owner cannot switch it on or raise the limit; the app only reads it.

**What the owner does** (admin → Branches): add each store with a pin on the map, phone, opening hours, whether it delivers and/or offers pickup, a delivery distance (0 = no limit) and an optional delivery fee of its own. Per branch there is a **Stock** tab (what is on its shelves) and a **Staff** tab (logins).

**How an order is routed**
- *Delivery*: the shopper shares their location or drops a pin. The order goes to the nearest branch that delivers there **and has every item**. If none can, checkout says why (out of range, or items missing) and suggests pickup.
- *Pickup*: the shopper picks a branch that offers pickup and has every item. Pickup is free; no address is asked. Statuses read "ready for pickup" and "collected".
- The same logic runs in the checkout preview and on the server, so the shopper sees what will happen. Delivery fee = the branch's fee (or the store's usual fee), with free-delivery-over still applying.

**Stock.** Stock is per branch. The shop-wide number shown to shoppers is the total of open branches. An order takes stock from its branch; cancelling or a received return puts it back there. The product form and the plain `stock` column in Excel are ignored in this mode (new variants start at 0). In the import use columns named `stock:<branch name>`, for example `stock:Gulberg`. The first branch added can start with the stock the shop already has.

**Staff.** Each branch can have logins. They sign in on the normal Log in page and land on `/branch`: only that branch's orders (confirm, ready for pickup / hand to courier, collected / delivered, cancel) and its stock. Another branch's order looks like it does not exist. Returns and everything else stay with the owner. The branch also gets an email for every order assigned to it.

**Owner tools.** Orders show their branch and can be filtered by it; an order that is not shipped yet can be moved to another branch that has the items (stock moves with it). A branch with open orders cannot be deleted (pause it instead). Pausing a branch removes its stock from the shop total.

Not included: choosing which branches may sell which product (a branch "sells" a product when it has stock of it).

---

## Warehouses, stock ledger, transfers and expiry

An optional add-on for stores that keep stock in more than one place. It needs Branches.

**Stock tracking without warehouses.** A store with only Branches can switch on stock tracking itself: Admin → Branches → *Turn on stock tracking* (`PUT /api/admin/branches/stock-tracking`, owner only, stored as `settings.stock_tracking`). It gives the Stock area (receive from suppliers, count, write off, expiry batches, history, reports) with each branch as the place. Transfers and the Warehouses page need the add-on. It cannot be switched off again, because batches and the history would no longer match the numbers. Stores with the add-on always have tracking on.

**Switch it on (service owner only).** Console → customer → **Warehouses** card, or `node scripts/customer.mjs warehouses "Acme" --on --max=3` (`--off` to stop; nothing is deleted; `--max` is the plan limit, 0 = unlimited). It is refused while Branches is off.

**Places.** Admin → **Warehouses**: the first one is the central warehouse (the default source for requests). Each warehouse has its own staff logins (role `warehouse`, they land on `/warehouse`). Branch managers use the same Stock screen at `/branch`. Staff are always limited to their own place; the owner picks a place on Admin → **Stock**.

**Ledger.** Every stock change is a row in `stock_movements` (sale, return, receive, transfer out/in, write-off, expired, count, opening). While tracking is on (add-on, or switched on by the owner), typing stock numbers is refused (`409`); with it off, typing still works and records a `count` row.

**Flows.**
- *Receive* at a warehouse or directly at a branch (quantity, unit cost, batch number, expiry date, supplier name, reference, optional "update purchase price").
- *Request / transfer*: requested → approved (may be less, the rest is closed) → dispatched (stock leaves the sender) → received (a short receipt is recorded as a discrepancy). The request form shows what the warehouse has for each product, and the approver sees **In stock** next to each line. **Approving more than the warehouse has is refused**, and approving (or sending) less than was asked **requires a reason**, which the branch sees on the request. The warehouse can also send less than it approved, with a note. Also rejected and cancelled. A sender can push stock (starts approved) and warehouses can send to warehouses. Low-stock *suggestions* come from min/target levels; nothing is requested automatically.
- *Expiry* is opt-in per product ("Has an expiry date"). Stock is kept in batches, sales take the earliest expiry first (FEFO), and a batch past its date is quarantined by a lazy sweep (no cron) before sales and expiry reads.
- *Write-offs* have a reason, who bears the loss (store or supplier) and an optional photo. They need owner approval unless the owner raised them or they are under the limit in Stock → Settings. Counts post signed corrections: finding more is saved at once, and finding fewer is saved at once for the owner and under the same limit, while a bigger shortfall counted by staff waits for the owner (the stock stays as it is until approved). An item with a count waiting cannot be counted again until it is decided.

**Reports** (Admin → Stock → Reports, `/api/stock/reports/{value,low,losses,discrepancies}`): stock value by place, low stock, losses, and transfers that arrived short. Plus a per-product history.

**Excel import.** Sheets `Warehouses`, `WarehouseStaff`, `StockLevels`; Products/Variants get a `has_expiry` column and `stock:<branch or warehouse name>` columns (written as `opening` ledger rows). `web/public/full-store.xlsx` includes all of them.

**Not included:** supplier records, purchase orders, supplier bills and payments, shelf/bin locations, online selling from a warehouse, and forecasting.

---

## Reviews and the product page

Shoppers rate a product from 1 to 5 stars and write a comment on its page (the form opens in a side panel). A signed-in shopper's name comes from the account; a guest types one. A signed-in shopper who bought the product gets a "Verified purchase" tag.

**Limits** (in `api/shared/services/reviews/index.js`, `LIMITS`): 3 reviews an hour and 10 a day per person (the account, or the network address for a guest), one review per product (a guest can review the same product once a day), comments of 5 to 1000 characters, no links. Hidden reviews do not count.

**Top rated / Most reviewed.** `GET /api/products?sort=top_rated` and `sort=most_reviewed`, in the shop's sort menu, and "Top rated" as the source of a home page row. `top_rated` sorts by `(stars + 3×2) / (reviews + 2)`: a few neutral 3-star reviews are added to every product, so one 5-star review does not beat fifty good ones, and a product nobody reviewed ranks between well and badly reviewed ones. Large-shop mode keeps the score in `product_index` (index schema 3).

**Admin → Reviews** lists reviews with search and Shown/Hidden filters. Hide takes a review off the page and out of the rating; Delete removes it. Staff get a "Reviews" permission area.

**Endpoints:** `GET/POST /api/products/:slug/reviews` (page and sort with `?page=&sort=newest|highest|lowest`), `GET /api/admin/reviews`, `POST /api/admin/reviews/:id/hide|show`, `DELETE /api/admin/reviews/:id`.

Existing stores need "Update" once so the `product_reviews` table exists. Tests: `npm run test:ratings`, `npm run test:description`, and the `reviews` e2e section.

## Team (staff logins with their own permissions)

The owner can give staff their own login to the admin and choose what each person may see, change and delete.

**Switch it on (service owner only).** In the Console open the customer, then the **Team (staff logins)** card. From the terminal: `node scripts/customer.mjs team <slug> --on --max=5` (`--off` to switch off; `--max` = how many staff the plan allows, 0 = no limit). Turning it off keeps the staff and their permissions; their logins just stop working. The app only reads this switch (`store_team`).

**Add staff (owner).** Admin → **Team** → *Add staff*: name and email. The staff member gets an email (template *Staff invitation*, editable under Admin → Email) with the sign-in email and a button to choose their own password; the link works once for 48 hours, and a new invitation can be sent only after it has expired. The owner never sees or sets the password. A staff member signs in on the normal admin page and sees only the pages they were allowed.

**Permissions.** The **Permissions** button on each row opens a sidebar with switches per area: view, edit, delete, and for products the edit is split into *edit details*, *update prices*, *add and change variants* and *change stock* (plus *add new* and *delete*). Switching on anything also switches on *View*. **Revoke** signs the person out at once and blocks sign-in until you *Give access back* (permissions are kept); **Remove** deletes the login.

**How it is enforced.** On every `/api/admin/*` request the server loads the staff member's row (so revoking is immediate) and checks `api/shared/lib/permissions.js`: each admin path and method maps to a permission, and anything not listed (Team, Payments, Sales tax, FBR, Tax authority, the till, prescriptions, Stock page, clearing data) is for the owner only. A product save is compared with the saved product (`productChanges`), so a person who may only update prices can save a new price but not a new name, stock count or variant. The screens hide or grey out what a person cannot use; the server is the real check.

## POS (the till)

An optional add-on for stores with branches: a cashier sells at the counter on a tablet, phone or PC. A counter sale is an ordinary order, so stock, reports and profit work as before.

**Switch it on (service owner only).** It needs Branches. In the Console open the customer, then the **Till (POS)** card (it appears once Branches is on). From the terminal: `node scripts/customer.mjs pos <slug> --on --max=3` (`--off` to switch off; `--max` = how many cashier logins the plan allows). New customers: `onboard-customer.mjs ... --branches --pos --max-cashiers=3`. The app only reads this switch.

**Cashiers.** Admin → **Till (POS)** → Cashiers: each login belongs to **one branch**, with its own limit for discounts it may give alone (%) and whether it may refund alone. The cashier signs in on the normal Log in page and lands on `/pos`. A cashier sees the till and nothing else: every other page redirects back to `/pos`, and the server answers 403 to the admin and branch-app APIs (a cashier token is not admin and not branch staff). Removing a login, pausing the branch or switching the till off ends access at once.

**Selling.** Open a shift first (count the opening cash). Scan a barcode or search by name/SKU, tap items, change quantities, optional discount (percent or amount), coupon code and customer name/phone. Pay by cash (with change), card, wallet, or split across several. Stock comes off **that branch's** shelf; the order is created paid and delivered straight away. Prices and promotions are worked out by the server (the screen only shows its quote). A sale carries a client id, so a double tap or a retry returns the same receipt and never sells twice; two tills selling the last item cannot both succeed. Carts can be held and resumed (branch-wide, up to 30).

**Barcodes.** Each variant can have one barcode (admin product form, or a `barcode` column in the Excel sheets; blank = leave alone). A barcode is unique in the whole shop (case does not matter) and may use letters, digits and `- _ . / +` (3 to 48 characters). A USB scanner types into the search box and presses Enter: a known code adds the item, an unknown code shows "not found". Shoppers never see barcodes.

**Discount limits and the manager PIN.** The owner sets a 4 to 8 digit PIN (Admin → Till → Receipt & PIN). A discount above the cashier's limit, or any refund for a cashier who may not refund alone, needs the PIN typed on the till. Five wrong tries lock that cashier for 15 minutes.

**Shifts.** Expected cash = opening cash + cash sales - cash refunds (card and wallet never touch the drawer). Closing needs the counted cash; a difference needs a short note. The owner can close a shift a cashier forgot (Takings → Shifts). A branch cannot be deleted, and a cashier cannot be moved, while a shift is open.

**Refunds.** At the till: Sales → open the sale → Refund items. Partial by item and quantity, a reason is required, money goes back the way it was paid, optional "put back in stock". A refund takes its share of any discount, and the last refund returns exactly what is left. A fully refunded sale becomes "returned". Counter sales cannot be changed or returned through the normal Orders tools, and branch staff do not see them.

**Receipts and reports.** Print 58 mm, 80 mm or A4 (set the default and header/footer text under Receipt & PIN). Admin → Till → Takings: totals, by payment method, refunds, per day, per cashier, per branch and every shift with its cash difference (up to one year).

**Not included yet:** offline selling, FBR / PRAL Digital Invoicing, batch and expiry tracking.

---

## Sales tax: federal and provincial (Pakistan)

Every store has one sales tax setting: **none** (the default, nothing changes), **federal** (goods, collected for the FBR, standard rate 18%) or **provincial** (services, collected by the province's revenue authority). It is chosen when the store is set up and the rest of the app follows it.

| Province | Authority | Starting rate |
| --- | --- | --- |
| Punjab | Punjab Revenue Authority (PRA) | 16% |
| Sindh | Sindh Revenue Board (SRB) | 15% |
| Khyber Pakhtunkhwa | KP Revenue Authority (KPRA) | 15% |
| Balochistan | Balochistan Revenue Authority (BRA) | 15% |
| Islamabad Capital Territory | FBR (sales tax on services) | 15% |

The rates are **starting values**. They change with each Finance Act, and sources disagree for Islamabad, so confirm the current rate with the authority; the owner can edit the rate at any time.

**Set it (service owner).** Console: when adding a store, the *Sales tax* choice (none, federal, provincial and the province); for an existing store, the *Sales tax* card on its page. Terminal: `node scripts/customer.mjs tax <slug> --mode=provincial --province=punjab` (`--mode=federal`, `--mode=none`, `--rate=14` to set another rate), and `onboard-customer.mjs ... --tax=provincial --province=sindh`. Choosing a province sets that province's standard rate; choosing the same province again keeps an edited rate. A provincial store cannot have FBR invoicing on (FBR is for federal tax): turn FBR off first.

**What changes in the admin.** A store that charges tax gets **Admin → Sales tax**; a provincial store has no **FBR** page. Product form: *Tax rate (%)* (empty = store rate, 0 = exempt) and the profit note takes the tax out. Reports: a **Sales tax** report (by day, CSV) and a Sales tax tile in the summary; the dashboard shows tax collected; **profit** no longer counts tax that is inside the prices. Excel import: `tax_rate` column on Products (16, 16% or Exempt; blank keeps the saved rate). Stores with no tax see none of this.

**Owner (Admin → Sales tax).** The rate (with a "use the standard rate" button), whether shelf prices include the tax or the tax is added at checkout, whether delivery is taxed, the registration number (NTN/STRN) and business name printed on till receipts, tax collected in the last 30 days.

**How it is worked out** (`api/services/tax`, mirrored for display in `web/src/shared/lib/tax.js`). Per line: the line's own rate, else the store rate. Discounts (promotions, codes, points, a cashier's discount) are spread over the lines before the tax. Prices that include tax: tax = amount x rate / (100 + rate), the total does not change. Tax added on top: tax = amount x rate / 100 and the total grows by it. Whole rupees, rounded per line. The server decides; the cart only shows it.

**What is stored.** `store_tax` (one row); `products.tax_rate`; on each order `tax`, `tax_note` (the rule at the time: mode, province, authority, rate, registration number) and `tax_included`; on each order item `tax_rate`. Changing the rate or the mode never touches orders already placed. Where it shows: cart and checkout, the order (customer account, track page, admin, branch app), the order emails, the till quote, receipt and refunds (a refund returns the price and its tax; the last refund returns exactly what is left), reports and the dashboard. Migration `0002_provincial_tax.sql`.

**Not included / to confirm with your accountant:** BRA (Balochistan) has no public technical interface that we could find, and Islamabad (ICT) goes through FBR; PRA, SRB and KPRA are connected, see below. The tax report counts a sale's tax until the whole order is returned or cancelled (a partial counter refund is not deducted); orders brought in from another shop keep no tax split; reduced rates for card payments, exemptions by service type and withholding tax are not modelled (use a product rate for exemptions). Treat the figures as records to check, not as a tax return.

### Reporting till sales to PRA, SRB or KPRA

A provincial store can send every till sale to its authority and print the invoice number and QR the authority returns. The connector code lives in the app (`api/services/authority/`); the **business enters what its authority issued** under **Admin → Tax authority** and the app makes the real calls. No Console step is needed. The page appears for Punjab, Sindh and Khyber Pakhtunkhwa stores only (Balochistan has no public interface; Islamabad uses FBR).

| Province | Authority | What the business enters | What is sent |
|---|---|---|---|
| Punjab | PRA (Software Fiscal Device spec v1.2) | POS Registration Number, token (test and live), a PCT code | `POST https://ims.pral.com.pk/ims/{sandbox\|production}/api/Live/PostData`, `Authorization: Bearer <token>`, invoice with items; refunds are InvoiceType 3 with `RefUSIN` |
| Sindh | SRB (POS API, cloud) | POS ID, POS user name and password | `POST https://pos.srb.gos.pk/ePOSGateway/v1/SalesInvoiceService.api`, invoice-level JSON (one rate, sale value, tax, net) |
| Khyber Pakhtunkhwa | KPRA (RIMS API) | NTN (from Sales tax), POS ID, key | `POST https://kpra.gov.pk/api/rims-integration`; refunds `POST .../api/kpra-credit-note` |

**How it works.** The sale is saved first, then sent. If the authority cannot be reached the sale still completes; the invoice waits and is retried (1, 5, 15, 60 then every 360 minutes, by the 5-minute schedule and whenever the till sells or the admin page opens). A rejected invoice shows the authority's reason; fix it and press **Send again**. Each invoice carries our own number (the order number) as `USIN` / `invoice_no`, and a refund becomes a credit note `<order>-CN1` that points at it, so a repeated request never creates a second invoice. The receipt prints `PRA invoice <number>` and a QR (PRA: its search page; KPRA: `kpra.gov.pk/api/?pos_id=..&invoice_no=..`; SRB: the link SRB returns). Prices that include tax are split out of what was actually paid, after discounts, so sale value - discount + tax = bill exactly.

**Modes.** *Practice* (default): a built-in test authority answers in each authority's shape and checks credentials, required fields, the sums and repeated numbers, so you can see the whole flow without registering. *Authority test*: the authority's sandbox, with test credentials. *Live*: real invoices. Credentials are stored **encrypted** (AES-GCM, key derived from `APP_SECRET`/`JWT_SECRET`) and are never sent back to the browser (only the last four characters). Saved requests hide the key / password.

**Registering (the business does this).** PRA: register the POS at reg.pra.punjab.gov.pk, take the token from POS Details; production calls must come from a server IP PRA has whitelisted (email eims@pra.punjab.gov.pk; needed for a server outside Pakistan). SRB: the POS ID, user name and password come from SRB. KPRA: register on the KPRA POS Registration Portal, then My Business, and download the POS ID and key.

**Tested against what.** `npm run test:authority` runs the connectors over real HTTP against a stand-in server (`scripts/lib/fake-authorities.mjs`, 20 checks); `npm run test:outbox` and `npm run test:similar` cover the outbox and the ranking and the e2e section `30j-authority` runs the till, refunds, outages, retries and the admin screens in practice mode. **None of this has been tried against the real PRA, SRB or KPRA servers**, which need a registered POS. Expect small corrections on first contact:
- PRA documents only `Code: "100"` for success; its failure codes and `Errors` format are not published, so rejections show whatever text PRA returns.
- SRB: the cloud guide could only be partly read. Request fields follow its published example; the response is read leniently (`QRCodeLink`, an invoice id key, `resCode "00"`). **SRB credit notes are not sent** (the format is not published where we could see it): a refund is flagged on the page with a clear message, record it in SRB's portal, then press **Dismiss**. SRB's sandbox is not separated from live in the new guide.
- KPRA: the page is ambiguous on whether `key` is needed on the live endpoint (we send it, as its examples do); a repeated invoice may be "rejected or ignored", so a 409 counts as already recorded.
- PRA `PCTCode` is one store-wide code (Setup); per-product codes are not modelled. Online (website) orders are **not** reported, only till sales and refunds, as with FBR.

**Stores.** Tables `store_authority`, `authority_pos` (per branch, `''` = store default) and `authority_invoices`; migration `0003_authority_connectors.sql`. Turning the store's tax away from that province switches reporting off by itself. To test against a stand-in, set `AUTHORITY_BASE_URL` (requests go to `<base>/<pra|srb|kpra>/<invoice|credit>`).

### How the reporting code is organised

- `api/services/outbox/`: the reliable outbox shared by FBR and the authorities. A row per message, locking (two workers never send the same one), backoff, giving up after 40 tries, `Retry`, `Dismiss`, counts. It knows nothing about any one system: each user supplies one `process(row)` that returns `posted`, `retry` or `reject`. Anything it throws is logged and retried, never lost.
- `api/services/taxReporting/`: the single door the till uses (`afterSale`, `afterRefund`, `flushDue`, receipt blocks). A failure in one reporter never stops the others or fails the sale. To report to one more place, write a module with those functions and add it to `REPORTERS`.
- `api/services/authority/authorities/{pra,srb,kpra}.js`: one file per authority (its address, request, reading of the answer, POS ID rules and the practice-mode checks). To add an authority, write one file in the same shape and add it to `registry.js`.
- Also in `authority/`: `facts.js` (a sale as neutral facts), `config.js` (settings and credentials, all validated), `crypto.js`, `client.js` (HTTP), `queue.js`.

**Validation.** Everything the owner types is checked before saving: POS ID format per authority, token length and no spaces, no control characters, lengths, true/false flags, an unknown mode, an unknown branch. Going live or enabling needs the registration number, the POS ID, the credential for that mode and (PRA) a PCT code, and nothing is half saved. Invoices search escapes `%` and `_`; list filters are whitelisted.

**Logging.** `api/shared/lib/log.js` writes one JSON line per event (`{level, event, at, ...}`), for example `outbox.rejected` with the invoice id, order, attempt and reason. Warnings and errors always log; info (`outbox.posted`, `outbox.retry`, settings changes) only when `LOG_REQUESTS=on` (or `LOG_LEVEL=info`). Fields named like a password, token, key, secret or authorization are redacted before writing. `AUTHORITY_TIMEOUT_MS` (1000 to 20000, default 8000) limits how long a till sale waits for the authority; the rest is sent later.

## FBR digital invoicing (Pakistan)

An extra for stores with a till. Every till sale is sent to FBR's Digital Invoicing API (v1.12) as a sales tax invoice. The receipt prints the FBR invoice number, the outlet's POS ID and the QR code (version 2, printed 1 x 1 inch). Refunds are sent as credit notes (a "Debit Note" in FBR's wording that points at the original invoice).

**Turn it on.** Console → the store → FBR invoicing (needs the till). Pick a mode:

| Mode | What happens |
|---|---|
| Practice | A built-in stand-in for FBR answers. No token, nothing leaves the store. Use it to learn the screens and for demos. |
| FBR sandbox | Sends to `gw.fbr.gov.pk/di_data/v1/di/postinvoicedata_sb` with the sandbox token. |
| FBR production | Same, live endpoint and live token. |

**Tokens** are per business (NTN), issued in the IRIS portal, and the sandbox and live tokens differ. Paste them into the Console's FBR window. They are stored as secret settings and never in the database or the admin screens:
`FBR_SANDBOX_TOKEN`, `FBR_PRODUCTION_TOKEN`; for a second business in the same store `FBR_SANDBOX_TOKEN_<KEY>` and `FBR_PRODUCTION_TOKEN_<KEY>`.

**Owner (Admin → FBR).** Business name, NTN/CNIC, province, address; a POS ID per branch (a branch can belong to another business); store-wide tax defaults (HS code, unit, sale type, rate) for products without their own; the list of products that would be rejected; the invoice list with the reason for every rejection and "Send again"; the sandbox tests FBR asks for before issuing a live token.

**If FBR is unreachable** the sale still completes. The invoice waits in the `fbr_invoices` table and is retried after 1, 5, 15, 60 and 360 minutes (cron every 5 minutes, and whenever the owner opens the screen). A token that FBR refuses, or missing tax details, is "rejected" with the reason and waits for the owner to fix it.

**Assumptions to confirm in the sandbox with your accountant:** shelf prices include sales tax (the tax is taken out of the price); a basket discount is spread over the lines and sent as zero discount with reduced values; further tax and extra tax are 0; one credit note per invoice (FBR allows only one); online shop orders are not sent (the till only); the FBR logo is not bundled (add it to the receipt footer image if your licence allows).

**FBR fee.** Pakistan adds a small fee (Rs. 1) per invoice. Set it in the Console's FBR window ("FBR fee added to every sale"; 0 adds nothing). While FBR is on, the till adds it to every sale automatically, the receipt prints it as its own line, and it is not part of the invoice lines sent to FBR. It is refunded only when the whole sale is returned.

**Importer.** Products sheet columns `hs_code`, `tax_rate` (`18%`, `10%`, `0%`, `Exempt`), `fbr_unit`, `sale_type`; an `FBR` key/value sheet (`business_name`, `ntn`, `strn`, `province`, `address`, `hs_code`, `unit`, `sale_type`, `tax_rate`); an `FBROutlets` sheet (`branch`, `pos_id`). The demo workbook (`web/public/full-store.xlsx`) includes sample values: replace the sample NTN and HS codes with real ones.

## Speed: fewer database trips, one call per page
D1 is reached over the network, so what makes a page slow is the **number of queries**, not their size. Every response carries `X-DB-Queries` and a `Server-Timing` header (open the browser's Network tab → a request → Timing), so a slow page can be traced to its queries.

**On the server**
- One query at the top of every request reads the subscription and a *data version* together (`store_version`, migration `0004`). The version goes up after every change made through the API (not after page views, price quotes or sign-in).
- The catalog (products, variants, filter values, categories, promotions, settings, tax and prescription switches) is kept in the server's memory while the version is unchanged, so product lists, search, similar products, wishlist and the settings parts cost that one query. A change by the admin shows in the very next read; `CACHE_TTL_SECONDS` (default 30) only covers promotions or launches that start by the clock, and changes made directly in the database.
- A request that changes data never reads from the cache, so it sees what it just wrote.
- Queries that do not depend on each other run together (product page, orders, dashboard, products list).
- The admin dashboard's counters are one query; the "my orders" items are one query for all orders.

**In the browser**
- The look and the shop's switches come in one request (`/api/settings?parts=core,shop`); the staff part only after a staff sign-in, and staff never load a wishlist.
- `web/src/shared/api/client.js` sends the same GET only once at a time and remembers categories, deals, settings and the shopper's account for a short while; any change forgets them. The Appearance preview (an embedded page) does not look up the sign-in.
- `npm run audit:calls` and the `calls` browser test fail when a page repeats a request.

Measured on the demo store (39 products, `npm run profile`): product lists, search, similar products and deals went from 5–12 queries to 1; "also viewed" from 26 to 3; the dashboard from 10 to 4. Production speed gains were not measured on a live D1.

## Loading states and "also viewed"

Every request moves a thin bar across the top of the store, the admin and the Console (it waits ~120 ms, so quick requests never flash it). Lists show grey skeleton rows and pages show a skeleton layout until the data arrives.

When a practice store goes live, its uploaded files (photos, return pictures, prescriptions) are copied to the live photo storage (R2). If R2 is not turned on in the Cloudflare account the move stops before changing anything and says how to turn it on. Files are copied four at a time with retries, and the store's Updates tab has **Copy photos again** to repeat the copy safely.

The product page ends with two rows. **Similar products** (`GET /api/products/:slug/similar`, `api/storefront/services/catalog/similar.js`) ranks the other products by what they are: the same category (strongest), shared filter values (colour, material, any custom filter), a close price and words in common in the name. Products you can buy come before sold-out and coming-soon ones, price alone never makes a product similar, and the order is stable. **People who viewed this also viewed** is by behaviour: each browser makes up a random id (no name, email or account) and reports the products it opens; products viewed by the same visitors are ranked by cosine similarity over the last 90 days. That row is hidden until there are shared views (the API still tops it up from the category, but Similar products already covers that).

## Couriers (PostEx, TCS, Leopards) and COD returns

**Couriers** in the admin menu. Each shop turns on only the couriers it uses: none, one, two or all three. Open **Setup**, choose a courier, enter its keys, pick a mode and switch it on. Keys are saved in the database and are **never sent back to the browser** (a saved key shows as "saved"; leave the box empty to keep it).

| Courier | Keys the admin enters | Other settings |
|---|---|---|
| PostEx | API token (merchant dashboard) | pickup address code |
| TCS | username, password, API key (developer.tcscourier.com), cost center code | origin city |
| Leopards | API key, API password (dashboard, API Settings) | origin city, sender details |

Modes: **Practice** (built in, nothing leaves the shop; you move parcels along by hand to see every case), **Test** (TCS and Leopards sandboxes) and **Live**. Use "Save and test connection" to check the keys.

How it works
- Open an order, choose a courier, **Book**. The order becomes *shipped* with the courier's tracking number. A cash-on-delivery order tells the courier to collect the order total; a paid order collects nothing.
- Booked parcels are followed automatically (the Couriers page checks a few live parcels each time it opens, or press *Check for updates*). The courier's own words are mapped to one set of states: booked, picked up, on the way, out for delivery, delivery failed, delivered, coming back, returned, cancelled.
- *Delivered* marks the order delivered and a cash order **paid** (collected by the courier). The **Cash** tab lists what each courier owes you; press *Courier paid me* when the money arrives.
- **COD returns.** A failed delivery is counted. When the courier sends the parcel back the order shows it in the **Returns** tab, and nothing changes in stock until you press *Parcel is back, restock*: then the items return to stock and the order is closed as cancelled (a cash order was never paid, so there is no refund). The admin also sees a warning on a new order from a phone number whose parcels came back before.
- A booking can be cancelled while it is only *booked*; the order goes back to confirmed and can be booked again. *Book confirmed orders* books many at once.

Checked with the practice courier in the browser tests (`couriers` and `integrations` sections) and with `npm run test:couriers`, which checks what we send to and read from each courier using pretend replies. **PostEx** follows its public API. **TCS and Leopards** are written from their merchant guides and partner libraries: confirm the field names with each courier's sandbox account before going live (the code that builds each request is in `api/admin/services/courier/adapters.js`, one function per call, so a correction is a few lines).

## Couriers on or off, and online payments (JazzCash): chosen when a store is set up

Two integrations are decided by the **service owner** (Console → Add a store, step *Couriers and payments*; later: store → **Couriers and payments** card; CLI: `node scripts/customer.mjs integrations "Acme" --couriers=on --courier-list=postex,tcs --payments=on`). The store's own admin cannot change them. They live in the table `store_integrations` (migration 0007). Stores that already had a courier turned on keep couriers on.

**Couriers.**
- *On, with a list* (PostEx, TCS, Leopards): the owner and branch managers get the **Couriers** module, and the order flow has *Book with courier*. Only the couriers ticked for the store can be set up or booked.
- *Off = manual* (the default for new stores): no Couriers module. On an order, staff use **Ship**: pick a courier from the list of Pakistani couriers (TCS, Leopards, PostEx, BlueEx, Trax, M&P, Call Courier, Swyft, Rider, Daewoo FastEx, Stallion, Kangaroo, Tranzo, Mark Cargo, Pakistan Post, Bykea, DHL, FedEx, UPS, or *Other…* to type a name and link), type the tracking id, and move the status by hand (shipped → delivered). The tracking id can be edited later. The list is in `api/shared/services/orders/tracking.js`.

**Online payments with JazzCash** (hosted checkout: card, JazzCash wallet or shop voucher on JazzCash's own page).
1. The service owner switches *Online payments* on for the store.
2. The store owner opens **Admin → Payments**, enters Merchant ID, Password and Integrity salt from their JazzCash merchant portal, chooses *Test* (sandbox) or *Live*, and turns JazzCash on. The password and salt are never sent back to the browser. The page shows the **return address** (and an IPN address, if the account has one) to enter in the JazzCash portal.
3. Checkout then offers **Pay online**. The order is placed as *waiting for JazzCash* and the shopper's browser posts a signed form to JazzCash. On the order page there is **Pay now** (a fresh form) and **I have paid** (looks at what JazzCash has reported).
4. JazzCash sends the shopper back to `/api/payments/jazzcash/return` with a signed result (and can post the same to the IPN address). **A result counts only when its `pp_SecureHash` matches the store's Integrity salt and its amount matches the order**, so a made-up "paid" answer changes nothing. Response code `000` marks the order paid; an order paid online **cannot be shipped or booked until it is paid**. If a payment was made but the result never arrived, the admin can check the JazzCash portal and use *Mark as paid myself* in the order's Payment box.

> **Not checked against JazzCash's official guide.** The form fields, the hash (HMAC-SHA256 over the salt and the sorted non-empty `pp_` values joined with `&`), the sandbox and live addresses and the response codes follow JazzCash's published integration pattern, but have not been compared with the official integration guide or tried on a sandbox account. Everything that depends on that wording is in **one file**, `api/shared/services/jazzcash/client.js` (`FORMS`, `checkoutFields`, the code lists). Before going live: compare it with the guide, fix what differs, run `npm run test:jazzcash`, and make a test payment in *Test* mode. There is no status-inquiry call yet (it would need the guide). The browser tests (`integrations` section) sign their own replies with the same code, so they prove our logic, not JazzCash's real behaviour.

## Bank transfer payment proof

A bank transfer order starts as *not paid* and **cannot be shipped or booked with a courier until it is marked paid**. The shopper uploads a photo, screenshot or PDF of the receipt (optional transaction id and amount) on the order success page, the track page or My orders. The file goes to private storage (`proofs/` in R2, never served by `/api/media`). In the admin, open the order: the **Payment** box shows the receipt; *Mark as paid* accepts it, *Refuse* asks the shopper for a better one and shows them the reason. The admin can also mark an order paid by hand (for example after seeing the transfer in the bank app) and take it back before the order is sent. The order list shows a *Receipt to check* tag. Receipt files are copied to the live bucket when a store goes live.

## Time slots (delivery and pickup windows)

Any store can let shoppers choose a day and a time window, like a grocery delivery. It is off until the service provider switches it on for the store in the Console (**Subscription → Features and limits → Time slots**), like Branches. While it is off, **Time slots** does not appear in the admin menu at all, and the Time slot column and the checkout card are hidden. Once on, the owner sets it up in **Admin → Time slots** (the **Setup** tab); **Bookings** shows who is booked into what for the next 7 days.

- **Weekly slots:** the windows offered each day of the week. One line fills in the week: pick the days, then *Open from 9 am to 5 pm in 2-hour slots, up to 10 orders each* and press *Add to week* (the line previews what it adds, and skips times that overlap slots you already have; choose *one slot* instead of a length for a single long window). Each slot then has − / + for its own order limit (0 = no limit) and a ✕ to remove it; *Close this day* clears a day.
- **Rules:** shoppers must choose a slot or may skip it; the notice needed (a slot that starts sooner than this is not offered: at 10:00 with 2 hours of notice, the first slot is one that starts at 12:00 or later); how many days are shown; the store's time zone (default Pakistan). **Days off** removes whole dates.
- **At checkout:** a *Delivery time* card (*Pickup time* for branch pickup) after the address: a row of days (Today, Tomorrow, Fri...) and the times of the chosen day. A slot with 3 or fewer places left says *Only 2 left*; a full one is shown but cannot be chosen.
- **The limit is kept by the server:** the order is saved together with a check that the slot still has room, so two shoppers choosing the last place at the same moment cannot both get it (the second is told to pick another). A cancelled order gives its place back.
- **Where the slot shows:** the order confirmation, the shopper's order, the order email, the admin order and the admin order list (a *Time slot* column when slots are on). The times are copied onto the order, so changing the weekly pattern later never changes an old order.
- Turning slots off, or never turning them on, changes nothing at checkout. Switched on with no slot yet, shoppers are not asked for a time. Switching them off in the Console keeps the weekly setup and booked orders; switching them on again brings it all back.

## Loyalty points

Customers earn points on what they buy and spend them as a discount, online and at the till. The owner switches it on in **Admin → Loyalty** (the **Rules** tab); **Members** lists everyone who holds points, with their history, and lets the owner add or remove points by hand (a reason is required).

- **Earning:** 1 point for every Rs. N paid for goods (default Rs. 100). Delivery fees and the FBR fee never earn points.
- **Spending:** M points are worth Rs. X off (default 100 points = Rs. 50), at least a set number at a time (default 100), and at most a share of the bill (default 50%). The server checks every rule again; the browser only shows what is allowed.
- **Online:** only for customers with an account (logged in, or creating one at checkout). The checkout shows the balance and a "Use points" box; **Account → Points** shows the balance and history. A guest sees a hint to log in.
- **Till:** the customer is found by **phone number**. Open *Discount, code and customer*, type the phone, and the till shows their points and a "Points to use" box. A customer who is new is registered on the spot when the sale is paid. 0300 1234567, +92 300 1234567 and 923001234567 are the same person.
- **Same person online and at the till:** a website account whose phone number matches a till customer takes over that customer's points the first time it opens its account or checks out. The phone number is not verified, so for a store with real money in points consider adding an SMS or email check before this link is made.
- **Cancels and refunds** take points back: points earned on the returned share are removed and points that were spent come back. A cancelled online order gives everything back, and re-opening it counts the points again; a till refund or a customer return takes back its share of the bill. A balance can go below zero if the points were already spent.
- **Expiry:** optional, in months. A balance is cleared after that many months without a purchase (off by default). It is applied when the balance is next looked at.
- **FBR:** points are treated as a discount on the sale, so they reduce the invoice value like any other discount.
- The rules live in `store_loyalty`, members in `loyalty_members`, every change in `loyalty_ledger`, and what points did on one order in `loyalty_orders` (all in `db/migrations/0001_baseline.sql`). The logic is in `api/shared/services/loyalty/index.js`.

## Pharmacy (prescriptions)

An optional add-on for pharmacies: products can be marked "prescription required", shoppers upload the prescription at checkout (or the cashier photographs it at the till), and a pharmacist approves it before the order goes ahead. It does not need Branches, but works with the till when that is on.

**Switch it on (service owner only).** Console → customer → **Prescriptions** card, or `node scripts/customer.mjs rx "Acme" --on` (`--off` to stop; nothing is deleted). New stores: `onboard-customer.mjs ... --rx`. The store needs R2 (the same `MEDIA` bucket as photos).

**Flag products.** Admin → product form → **Prescription required** (shown once the add-on is on). The flag only counts while the add-on is on.

**Checkout.** A cart with a flagged item shows a Prescription step: pick a saved approved prescription (signed in) or upload a photo/PDF (JPG, PNG, WebP or PDF, up to 8 MB) with patient name, doctor name and optional phone and doctor registration number. Without one the order is refused (`rx_required`).

**Held until approved.** The order is placed and its stock is reserved, but it cannot be confirmed, shipped or delivered (`409 rx_pending`) until a pharmacist approves. Cancelling is always allowed and returns the stock. If the prescription is rejected (a reason is required) the shopper sees the reason on the order (account or tracking page) and uploads a new one, which goes back to the queue.

**Pharmacists.** Admin → **Prescriptions** → Pharmacists: each login (name, email, password, licence number) signs in at `/login` and lands on `/pharmacist`, which shows only the review queue and the register. The owner can use the same desk. Approving sets how long it is valid (30 days, 3 months, 6 months, 1 year; default 6 months).

**Reuse.** An approved, unexpired prescription is saved against the shopper's account and can be picked on later orders (approved at once). At the till it is found by patient name or phone.

**Till.** A sale with a flagged item needs a prescription: a saved one, or a new photo. A new photo at the counter needs the manager PIN (the pharmacist on duty checks it); it is then approved and reusable. The receipt names the patient and doctor.

**Register.** Admin or pharmacist → Prescriptions → **Register**: every prescription-only item sold on an approved prescription (counter and online), for a date range up to a year, with patient, doctor, registration number and who approved it. Print it or save as CSV. Cancelled orders are left out.

**Privacy.** The files are stored privately (`rx/...` in R2). `/api/media` never serves them; they open only through `/api/rx/file/:id` for the pharmacist, the owner, the signed-in uploader, or someone holding the upload's own token. Nothing is cached.

**Not included yet:** emails to the shopper when a prescription is approved or rejected, an Excel column for the flag, controlled-drug (narcotics) rules, refill counts, and DRAP/e-prescription integrations.

---

## Reports

**Admin → Reports** (`/admin/reports`) holds the sales-related reports. The shop owner picks a report, a date range (today, yesterday, last 7/30 days, this or last month, this year, or any custom range up to a year) and filters. The state lives in the URL, so a view can be bookmarked or shared.

| Report | Shows | Filters |
|---|---|---|
| Sales summary | sales, refunds, net, average order, customers, profit, trend (day/week/month), best sellers, busy hours, compare with the previous period | channel, branch, status, payment, grouping, compare |
| Products | units, sales, average price, profit (per product or per variant) | channel, branch, status, category, search, sort |
| Categories | sales and share per category | channel, branch, status, category |
| Payments | by method, online vs counter, money taken at the till per tender | channel, branch, status |
| Discounts | codes and promotions used, price cuts | channel, branch, status |
| Returns & refunds | counter refunds and received online returns, reasons, requests | channel, branch, request status |
| Customers | spend, orders, repeat buyers (guests are matched by phone) | channel, branch, status, search, repeat only, sort |
| Cities | online orders by city | branch, status, payment |
| Branches | sales per branch (delivery/pickup/counter) | channel, status, payment (needs branches) |
| Cashiers | counter takings, discounts, refunds per cashier | branch, status (needs the till) |
| Stock | stock at cost and at price, low and sold-out lists | branch, category, level, "low" threshold, search |

Definitions: *sales* = orders that are not cancelled or returned (status filter can include them); *net* = sales minus counter refunds and online returns marked received (counted on the refund date); *profit* = items - purchase price - discount, leaving out orders with any item lacking a purchase price (the report says how many). Each report can be saved as CSV (formula-safe) or printed. API: `GET /api/admin/reports/:type?from=&to=&tz=&...` (admin only), `GET /api/admin/reports/options`.

## Upcoming ("coming soon") products

A product can be announced before it can be bought. There are two kinds, chosen per product (admin: product form, **Coming soon** section):

- **Price announced**: the shop shows the price with a "Coming soon" / "Coming 1 Dec 2026" label instead of Add to cart.
- **Price to be announced**: the shop shows "Price to be announced" and no number anywhere (the price is saved as 0 and the API never returns it).

Other settings: a launch date and time (blank = date to be announced), and "show it in the shop before launch" (off = hidden completely until it launches).

- **Launch is automatic.** The server compares the launch time with the clock on every request, so no job is needed. A product whose price is still "to be announced" stays coming soon after its date (it would have no price); set the price and turn Coming soon off.
- **Cannot be bought early.** Checkout refuses upcoming products ("is not on sale yet") whatever the browser sends. Promotions and bundles skip them, stock is not shown, and price filters and sorting ignore products without a price.
- **"Notify me".** Shoppers must be signed in: the product page offers a "Notify me" button for products that are coming soon **or sold out** and we email the address on their account (limited to 10 tries per network address per 15 minutes). One waiting list per product.
- **Emailing the people waiting.** Nothing is scheduled: the emails go out when you save a product (or run an Excel import) and it changes in one of these ways. Each has its own template in Admin → Email, and you can switch it off:
  - coming soon → on sale, with stock: "Product now available". The list is emptied once they are told.
  - sold out → in stock: "Product back in stock". The list is emptied.
  - price "to be announced" → a price, still coming soon: "Product price announced". The list is kept, they are emailed again at launch.
  A launch date passing on its own does not send anything. At most 40 emails go out per save; the product form shows how many are still waiting and has **Send email now** (for the rest) and **Copy emails**. An address is removed from the list only after its email was accepted by the mail service, so a failure never loses anyone.
- **Excel import.** Optional Products columns `upcoming`, `launch_at`, `price_tba`, `show_before_launch` (dates are UTC). Without those columns existing products keep their settings.
- **Limits.** Upcoming products count towards the store's product limit.
- **Existing stores** need "Update" once so the `product_launch` and `product_notify` tables exist.
- Shop page: an "All / Available now / Coming soon" switch (`?availability=upcoming|available` on `/api/products`).

## Online console (Cloudflare container)

The Console can run on Cloudflare instead of your computer, behind a password and an emailed sign-in code.

```bash
npm run cloud:console-sync -- --email=you@example.com --password='a long password' \
  --upload-customers
```

It builds the container image, publishes it and **prints the address**. Run it again any time to update the online console
(`--keep-login` keeps the same email, password and keys; leave it out to change them).

**Adding partners**

Each partner signs in with their own email and password, and the 6-digit code goes to their email. Nothing is redeployed; it works at once.

```bash
npm run cloud:admins -- add --email=partner@example.com      # makes a strong password and shows it once
npm run cloud:admins -- add --email=partner@example.com --password='12+ characters'
npm run cloud:admins -- password --email=partner@example.com # a new password
npm run cloud:admins -- remove --email=partner@example.com   # signed out at their next click
npm run cloud:admins -- list
```

The list is kept in the `admins` table of the console's own D1 database (password hashes only). Partners added before this version are moved into it the first time you run `cloud:console-sync` again. The owner login from `cloud:console-sync` always works and is not on the list. Everyone shares the same console and stores. Resend must be able to send to their email (a verified domain).

**What you need**
- Docker running on your computer (it builds the image) and a Cloudflare plan with Containers (Workers Paid).
- This computer signed in to Cloudflare (`npx wrangler login`, once). No token is needed to deploy.
- A Resend key for the code emails. If you already saved it in the console's billing settings, the command finds it; otherwise add `--resend-key=...` once. Without a verified domain, Resend only delivers to your own Resend account email, so sign in with that one or pass `--from="Name <you@yourdomain>"`.
- The online console needs a Cloudflare access token to create databases and publish stores. Paste it in the console's Setup page (the token box) after you sign in; it is saved with the console's other settings. If you used `--upload-customers` and your computer's console already had a token saved, the online console starts with it. Permissions to tick (account level): Workers Scripts, D1, Workers R2 Storage (all Edit), Account Settings (Read). If your token can see several accounts, also add `--account=ID` when deploying (or tick User > Memberships > Read); and for own addresses, Zone: Workers Routes and DNS (Edit).

**How sign-in works**: email + password, then a 6-digit code emailed to that address (valid 10 minutes, single use, 5 tries).
Six wrong tries from one place lock sign-in for 15 minutes. The session lasts 12 hours; "Sign out" is next to the version.

**What is different online**
- No practice stores (they need your computer). Set those up with the console on your computer, then make them live;
  `--upload-customers` copies only your live stores across.
- The console keeps its records (stores, settings, keys, invoices, partners, a history of every task) in its own **D1 database**
  (`<name>-db`, created and migrated by `cloud:console-sync`; tables are in `console/migrations/`, each change is a new numbered
  file). Nothing is saved as files or archives, so there is nothing to upload after a task: pages open from memory and changes are
  written to D1 within a fraction of a second. Each store's Cloudflare config file is kept in the database too and written back
  when the container starts. The first start after upgrading moves the old saved state (the R2 archive) into the database once.
- "Connect Cloudflare" is replaced by the token box on the Setup page.
- The first page after a quiet spell takes about half a minute while the container starts.

**The console's own database.** On your computer the console uses a SQLite database, `customers/console.db`; online it uses D1. Both have the same tables (`console/migrations/`). The first time the console starts after this change it moves the old files (`customers/*.json`, `_settings.json`, `_billing.json`, `*.env.json`, `*.secret`) into the database and puts them in `customers/_imported/` as a backup. Reading is from memory, so pages open at once. The Delete task writes a line before each step ("Deleting the published shop…", "removed 15 of 40 files") instead of everything at the end.

Checks: `npm run test:cloud` (sign-in gate and online mode), `npm run test:db` (the console database).

## Practice stores: one at a time

Only one practice store (a store that is not live yet) can exist at a time. Setting up a second is refused until the first is made live or deleted.

## Keyboard & speed for data entry
The admin is fully usable without a mouse. **Every shortcut uses Ctrl/⌘ or Alt, never a bare letter**, so typing in a field can
never trigger something by accident. Press **Ctrl/⌘ + /** anywhere for the full list.

| Keys | Does |
|---|---|
| Ctrl/⌘ + K | Command palette: type a page, product, customer, order or help article, then Enter |
| Ctrl/⌘ + / | Shortcut guide |
| Alt + D / O / P / R / C / U / F / A / E / I / S | Go to Dashboard / Orders / Products / Promotions / Categories / Customers / Filters / Appearance / Email / Import / Settings |
| Alt + N | New product / promotion / category / filter (whatever the page lists) |
| Alt + / | Jump to the page's search box |
| Alt + H | Help for the page you are on, beside your work |
| Ctrl/⌘ + S | Save |
| Ctrl/⌘ + Shift + S | Save and add another (keeps the category, clears the rest) |
| Alt + V | Add a variant row |
| Alt + 1-5 | Move an open order to a status |
| Enter | In a form, go to the next field; on the last field, submit |
| ↑ ↓ Home End, type a letter | Move through and pick from dropdowns, tables and palette results |
| Esc | Close the dialog, palette or drawer; focus returns to where you were |

Also built in: a "Skip to content" link, focus moves to the page title after every navigation, dialogs trap Tab, the product
form variants become one spreadsheet-style row each on wide screens (cards on phones), and number fields ignore the mouse wheel.

## Admin wiki
**Help & wiki** (sidebar, `Alt + H`, or the palette) has 35 guides written for this store: first-hour checklist, products and
variants, profit, promotions and how they combine, orders, appearance, import reference, D1/Postgres sync, troubleshooting
and a glossary. It has full-text search that forgives typos and synonyms, contextual suggestions per page, live calculators
(profit, price after promotions), saved checklists, a table of contents on each article, and an interactive keyboard trainer
(`/admin/help/keyboard-practice`). Content lives in `web/src/lib/wiki/content/*.js`; add an article by adding an object there.

## Browser tests (E2E)
`npm run e2e` drives a real Chromium through the whole store. It builds the web app, creates an **empty throw-away database**
in `.e2e-state/` (your dev data is untouched), starts the Worker on port 8799 with the security layer on, runs
`tests/e2e/main.mjs` and stops the server. First time only: `npm run e2e:install`.

Covered (everything except sending email): app-only security and cost-price privacy · admin sign-in and every admin page ·
Excel import (check, import, re-import, purchase prices) · categories · filters · products with purchase prices and limits ·
storefront (home, shop, filters, search, product page) · promotions of every kind, Deals page, bundle · sign-up, login,
profile, addresses, preferences, wishlist · cart, coupon, guest and account checkout, cancel · orders and statuses ·
customers · dashboard and profit · settings · appearance · phone layout · keyboard shortcuts, palette and focus handling · the help wiki · the subscription life cycle (validity shown, renew, expire, maintenance page, locked admin).

`npm run e2e -- --headed` shows the browser; `-- --only=shop,checkout` runs some sections (they build on earlier ones, so
sections that need products should run after `import`). Failed checks save a screenshot in `e2e-report/`. `npm run e2e:serve` leaves the empty test server running on port 8799 (handy for trying things by hand). To test a server
you started yourself, point `E2E_URL` at it - it must be an empty test store.

## Project layout

Where things live. Both the API and the React app are split the same way, so you always know whose code you are in:

| Folder | Belongs to | Rule |
|---|---|---|
| `storefront/` | the shop shoppers see | may use `shared/`, never `admin/` |
| `admin/` | the back office (owner, staff, till, pharmacist) | may use `shared/`, never `storefront/` |
| `shared/` | code both sides use | never imports from `storefront/` or `admin/` |

The rule is enforced: `npm run check` fails on an import that crosses it (`import-x/no-restricted-paths` in `eslint.config.js`).
If both sides need something, move it to `shared/`.

Inside the API a request always travels the same way: **route** (reads the request) → **service** (the rules) → **repo** (the SQL).

```
api/                           the store's Worker (the API), one per store
  index.js                     starts the app: CORS, database, login, routes, scheduled jobs
  storefront/                  what shoppers call (/api/...)
    routes/                    one file per area (catalog, orders, account, rx, payments ...)
    services/                  catalog (listing, search, large-shop index), orders, accounts, products
    lib/                       helpers only the shop uses (page cache, chunking ...)
  admin/                       what the back office calls (/api/admin/...)
    routes/                    one file per screen; routes/apps/ = branch staff, the till, pharmacist, stock logins
    services/                  products, reports, stock, pos, importer, migrate, store settings ...
    repos/ lib/                SQL and helpers only the back office uses
  shared/                      used by both
    db/                        D1 or Postgres, chosen by DB_DRIVER, with the same few calls
    middleware/                login, app token, errors, audit trail, subscription check
    services/<feature>/        rules both sides need (orders, discounts, loyalty, tax, stock, pos, rx, email ...)
    repos/                     SQL for the main tables
    lib/                       small helpers with no business rules (http errors, ids, jwt, validation ...)
web/                           the store's React app, built into the Worker
  index.html
  src/
    app/                       the entry: main.jsx, App.jsx (which screen for which address), maintenance pages
    storefront/                the shop
      pages/                   one file per screen
      components/<area>/       pieces of screens (cart, checkout, product, search, home, layout ...)
      hooks/ context/ api/ lib/ styles/
    admin/                     the back office
      pages/                   one file per screen
      components/<area>/       pieces of screens (pos, reports, stock, orders, fbr, import ...)
      hooks/ context/ api/ lib/ styles/
    shared/                    used by both
      components/ui/           buttons, fields, sheets, toasts, confirm dialog
      components/<area>/       pieces both use (account, checkout, orders, rx)
      hooks/ context/ api/ lib/ styles/   (base, layout and ui styles)
db/                            numbered database changes (migrations/, D1 and Postgres), checksums.json lock, seed.sql
console/                       the operator's Console (you run it; it is not part of any store)
  server/index.mjs             starts the Console
  server/routes/               its back end, one file per area (stores, billing, team, approvals ...)
  server/lib/                  helpers only the Console uses (audit, invoices, contracts, Cloudflare cost ...)
  ui/                          its page: index.html, console.css and js/ (numbered files, loaded in order)
  migrations/                  database changes for the Console's own database
  Dockerfile                   the image for the online Console
scripts/                       command-line tools: migrate, seed, onboard-customer, customer, db-sync ...
  lib/                         the engine the Console and the commands share (lib/ops/ = deploy, onboard, go live...)
  gen/ demo/                   test-data generator and demo activity
cloud/                         the online Console (a Worker that starts the Console in a container)
site/                          the marketing website (estoreops.app)
tests/
  unit/*.test.mjs              fast tests, no browser: `npm test`
  e2e/                         the browser tests: `npm run e2e` (run.mjs starts a throw-away server, main.mjs runs sections/)
  manual/                      tools that need a server you started yourself
```

Generated or private folders, never edit by hand: `customers/` (the Console's local database: stores and
secrets, ignored by git), `e2e-report/` (failure screenshots), `.e2e-state/` (the test database), `web/dist/` (built app),
`.wrangler/`, `node_modules/`.

### What is in the API's `services/` folders
Each feature is one folder with an `index.js` front door. The same feature name can exist on more than one side: the side
that owns the screens keeps its own rules, and `shared/services/` keeps what both need.

| Folder | What it does |
|---|---|
| `storefront/services/catalog/` | listing, search, filters and prices of products; `index*.js` is large-shop mode |
| `storefront/services/orders/ accounts/ products/` | shopper checkout, sign-in and profile, "notify me" and "also viewed" |
| `admin/services/products/ reports/ stock/ pos/ fulfilment/` | product forms and bulk price changes, admin reports, warehouses and the ledger, the till, branches |
| `admin/services/importer/ migrate/ store/` | Excel import, moving from Shopify, plan and limits, integrations |
| `shared/services/orders/ discounts/ loyalty/ tax/ rx/ email/ courier/` | rules both sides need |
| `shared/services/fbr/ authority/ taxReporting/ jazzcash/ outbox/` | tax authorities and payments; `taxReporting/` is the one door the till uses to report sales |

### Code style (lint)
`npm run check` runs Prettier (layout) and ESLint with the **Airbnb rules** (`eslint-config-airbnb-extended`, the ESLint 9 port).
- **Names say what they are.** One-letter names are an error (`id-length`, minimum 2; `_` for an unused argument is allowed). Use `product`, `event`, `index`, not `p`, `e`, `i`.
- **Deviations from Airbnb**, each with its reason in `eslint.config.js`: `camelcase` ignores database/API field names; `no-plusplus` allows `i++` in `for` loops; `no-continue`, `no-await-in-loop`, `no-bitwise` and `no-underscore-dangle` are off; `react/prop-types` and `react/jsx-props-no-spreading` are off (no TypeScript, many wrapper components).
- **Backlog.** About 1,000 existing places still break some Airbnb rules (mostly `no-nested-ternary`, `camelcase`, `no-plusplus`, `react/no-array-index-key`, `react/button-has-type`). They show as warnings, not errors; the list of those rules is the "cleanup backlog" block in `eslint.config.js`. Do not add new ones; remove a rule from the block when its count reaches zero.
- **Known limit of the renaming.** The one-letter names were renamed by a script that knows scope but not meaning, so many are generic (`item`, `value`, `text`, `result`). Rename them to the real thing when you touch the code.

### Conventions
- **One folder per feature, `index.js` is its front door.** Other code imports from the folder (`../pos/index.js`), not from the files inside it. Where a folder has many files, `index.js` only lists what they offer.
- **A file does one job and starts with a line saying which.** Aim for under about 400 lines and split by topic when a file grows past that. A few older files are still longer (for example `admin/services/stock/ops.js`, `web/src/console/flows/settingsFlows.jsx` and some e2e sections); split them when you next work in them.
- **No export without a user.** If only its own file uses a function, it is not exported.
- **Shared code lives once.** The server and the web app share `api/shared/lib/limits.js`, `color.js`, `filterDisplays.js` and `admin/services/importer/setIn.js`.
- **Shared code announces, it does not call.** When shared code must tell the shop something changed (the subscription middleware), it uses `api/shared/lib/changeHooks.js`; `api/index.js` connects the listener.
- **Names:** `*Input.js`/`input.js` check a form, `*Repo.js` is SQL, `routes/*.js` only read the request and call a service.
- **Checks before you commit:** `npm run check` (format and lint), `npm test` (unit tests), `npm run build`; before a release `npm run e2e`.

## Notes / limits
- Payments: cash on delivery and bank transfer (manual confirmation). Card gateways (JazzCash/Easypaisa/Stripe) are not wired.
- Stock is checked then decremented in one batch; two simultaneous buyers of the last item could still oversell. Add a
  guarded `UPDATE` if that matters at your volume.
- The page title and icon are set by the app after it loads; link previews on social media show the default title
  (single-page app).
- Product search and filters run in memory; swap `services/catalog` for SQL if you outgrow a few thousand products.


## The Add-a-store wizard

Seven steps: **The store** (name, owner), **Subscription and look**, **Modules**, **Limits**, **Where it runs**, **Support contact**, **Review**.

- **Modules** asks yes or no for each: sales tax (none, federal or provincial), branches, warehouses and the stock ledger, till and cashiers, FBR invoicing, pharmacy prescriptions, couriers (and which ones) and online payments. A module that needs another is greyed out until that one is on (warehouses and till need branches; FBR needs the till and federal or no tax).
- **Limits** sets products, categories, promotions and **shopper requests per day**, plus how many branches, warehouses and cashiers, for the modules that are on. `0` or empty means no limit.
- The same choices exist on the command line: `npm run onboard -- --warehouses --max-warehouses=2 --fbr --fbr-mode=mock --max-requests-per-day=20000` (see the top of `scripts/onboard-customer.mjs`).

### Requests per day

A cap on shopper traffic, kept in `store_request_limit` where only you can change it (Console → the store → Store limits, or `node scripts/customer.mjs limits "Acme" --max-requests-per-day=20000`). Over the cap, shoppers get a polite "try again tomorrow" (HTTP 429). The count restarts at midnight Pakistan time. The owner's and staff screens, sign-in, the payment gateway's calls back and the pages the shop needs to draw itself are never counted or blocked. Each worker adds its tally to the database every 10 requests and every request near the cap, so on several workers the cap can be passed by a few requests.

## Who did what

Every change made by a signed-in staff member (owner, branch and warehouse managers, cashiers, pharmacists) and every staff sign-in is written to `audit_log` with the person, their role, the area, what was entered and when. The owner reads it under **Admin → Activity** (filter by person, area, date, or search). Passwords, tokens, keys and similar fields are never recorded. Reading is not logged. Entries are kept for a year. When the Console updates a store's database it adds an entry too ("Database updated to 0009…").

## Versions

- **The app:** `version` in `package.json` (see `CHANGELOG.md`). Publishing a store stamps it on the store's record; the Console shows "needs update" for stores on an older one, and **Update all stores** brings them up to date.
- **The database:** numbered migrations in `db/migrations/`, checksummed by `npm run db:lock`, so a released one can never be edited. The store page in the Console shows the last migration it has and how many are waiting; publishing runs them first.
- **The data:** `store_version` is a counter that goes up after every change through the API. It is only used to keep the in-memory cache fresh.

## Phone numbers

Every phone field is spaced the Pakistani way as it is typed: `0300 1234567` (mobile), `042 35123456` (landline), `+92 300 1234567` (with the country code). In the shop and admin it is the `phone` prop of `Field` (`phone="international"` always shows `+92`, used for WhatsApp, which is saved as digits). The rules live in `scripts/lib/phone.mjs`, with copies in `web/src/shared/lib/phone.js` and `web/src/console/lib/format.js`; `npm run test:phone` fails if the three differ. The Console checks the owner's phone on a contract is a complete number. Orders, loyalty and tracking compare digits only, so older numbers written another way still match.
