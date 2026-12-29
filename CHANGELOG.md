# Changelog

The version number is `version` in `package.json`. Raise it with every change that stores must be updated for (minor for new features, patch for fixes, major for breaking changes); the Console compares it with the version each store was last published with and shows "needs update". Database changes are numbered files in `db/migrations/` and never edited once released.

## 1.30.9

- The side panels with many fields now open with what is needed and fold the rest, each folded group showing a one-line summary. New branch: name, address, map pin, delivers and pickup stay open; contact and opening hours, delivery distance and fee, and open or paused are folded. New warehouse: only the name is open. Courier setup: keys and mode stay open; pickup details and the default-courier switch are folded. FBR: business details stay open; default tax details for products are folded. A failed save opens the folded groups.
- Team, Payments, Email and the lists on these pages were already short, so they are unchanged.

## 1.30.8

- Appearance is redesigned to be calmer. Five tabs that fit on one line (Look, Brand, Home page, Shop page, Menu & footer) replace seven. Each tab opens with the few things most stores change, and the rest sits in folded cards with a one-line summary, such as "Main colour #0b4f8a, centred pages" or "6 rows below the banner". "Show all details" opens everything.
- Moved to where you would look for them: product options now sit under Shop page, templates under Look (folded, since they replace your settings), currency under Brand, announcement bar and footer under Menu & footer.
- The banner is split in two: headline and text stay open, while the picture, video, buttons and extra slides are a folded card. Exact colours, page width, button shape and banner pattern are a folded card under Look.
- The live preview now follows the tab: it shows the shop page while you edit the Shop page tab, and the home page otherwise.

## 1.30.7

- Long forms now open with only what is needed and fold the rest under "More details". The product page asks for name, category, price and stock; pricing details, description, photos, video, filters, coming soon and visibility are folded cards that show a one-line summary (for example "2 photos" or "Draft, hidden from shoppers"). Click a card to open it, or use "Show all details" to open everything (remembered on this device). If a save fails, the folded cards open so nothing is hidden.
- Same pattern on Promotions (name, products and discount stay open; shop display, schedule, promo code and visibility fold), Settings (delivery open), Loyalty, Tax, Slots, WhatsApp and the customer page.

## 1.30.6

- Contact for price: a product, or only some of its sizes and colours, can be shown without a price. In the product form, switch on "Ask customers to contact you for the price" (or tick "Contact for price" on a variant). Shoppers see "Contact for price" instead of a price, cannot add it to the cart (checkout refuses it too), and find WhatsApp, a phone call and a message to the store on the product page, whichever the store has set up. A message arrives in Messages with the product named in the subject.
- Products on request are left out of promotions, bundles, the till and bulk price updates, sort last when shoppers sort by price, and never show as sold out.

## 1.30.5

- Shop on a phone: the All / Available now / Coming soon switch is now a slim row of tabs with an underline under the chosen one, instead of a tall grey box of three buttons. It takes less room, reads as a switch between views, and sits clearly apart from the filter bar below it.

## 1.30.4

- Console: a store's overview no longer fails with "Container suddenly disconnected". It used to ask the database 15 to 20 questions one after another, each starting the database tool again, and a store on Postgres whose connection dropped could end the whole Console. It now asks everything in one call (an older store: about three), and a lost database connection only fails that one request.
- Product page: a category or a filter (and a new value for an existing filter) can be added right there, in a side panel, without leaving the product. Shown only to people who may edit categories and filters; the category limit is respected.

## 1.30.3

- Console, Add a store: the Modules step now offers everything the store page can switch: Appointments, Time slots, Team (staff logins, with a limit on how many), Messages and WhatsApp order messages. They were only available after the store was created. The summary lists what is ticked, and the onboarding command has matching options (and one for the restaurant type, which it was missing).
- Fixed: switching on Messages with no automatic replies written failed with a database error, both when creating a store and from the store page. Empty replies are now saved as empty text.

## 1.30.2

- Console: opening a store's admin and the subscription history are much faster. Each used to start the database tool three or four times, one after another; each now does it once. Opening the admin also no longer checks or updates the whole store first.
- Opening the admin from the Console: the store's sign-in page no longer shows "link is not complete" or a failure while a slow store is still answering. It reads the one-time code once and waits, so a slow answer is no longer mistaken for a failure that "fixes itself on refresh".

## 1.30.1

- Every deploy to `main` now also creates a GitHub release named after the version in `package.json` (tag `v1.30.1`), with that version's entry from this file as its notes, followed by GitHub's list of merged pull requests. A version that already has a release is skipped, so re-running a deploy is safe. A unit test fails if the version has no entry here.

## 1.30.0

- New feature, **Appointments** (salons, barbers, spas, car washes, clinics): the Console switches it on per store (Subscription tab). The store lists its services (a product marked as a service, with how long it takes) and its people (a profile with photo, bio, specialities, weekly hours, time off, and the services each one does, with an optional price or time of their own). Shoppers choose a service, then a person, then a free day and time, and are booked in; one customer at a time per person, so a time can never be given twice (the database refuses it). A booking is an ordinary order, so payment (pay at the store, bank transfer, JazzCash), tax, emails, reports and WhatsApp work as before. Customers see, move and cancel their booking (guests with the booking number and phone); the cancellation window and late fee are set by the store. The admin has a day calendar per person, a list of all bookings, a walk-in booking panel, visited / did not come (with an optional fee) / cancel / move, customer history, and a reminder sent by email or WhatsApp before the visit. Coupons and loyalty points are not applied to bookings. Four new email templates and two WhatsApp templates. A store that sells only bookings can switch on "Only offer bookings" (Appointments, Settings): the shop then opens on Book now, and the home page, catalogue, deals, search, cart and checkout are hidden; ordinary orders are refused. Migration `0026_appointments.sql`.
- Deleting a product that has orders or bookings now archives it instead of deleting it: it leaves the shop and the lists, keeps its order history, shows under the new **Archived** filter, and comes back when it is shown again. A product that was never ordered is still deleted for good. Existing bookings of a hidden or archived service can still be moved. Migration `0027_product_archive.sql`.
- Console: a new sales partner is no longer given a password to pass on. The agreement is emailed to them, and when they sign it for the first time their sign-in details (address, email, a password) are emailed to them. If that email cannot be sent, the password is left as it was and the People screen says so, so the admin can use New password. Signing again later never changes a password.
- The shop header sizes its search box from the header's own width, so nothing overlaps when the cart is docked beside the page.

## 1.29.9

- Security (CodeQL "file system race condition", high): settings files and the migration lock are no longer checked for first and then read or written. A missing file is reported by the read itself, and a write goes to a new temporary file that is renamed over the old one in one step, so a half-written or mixed file cannot be left behind. New `scripts/lib/files.mjs`, with a unit test.

## 1.29.8

- Security (CodeQL findings): HTML tags and comments are removed until none are left (rich text, Shopify import text); "&amp;" is decoded last so text is not decoded twice; Windows argument quoting escapes backslashes before quotes; sign-in codes are drawn without modulo bias; the Console's error log strips line breaks from the address; the two third-party GitHub Actions are pinned to a commit. A regular expression for SRB invoice fields is anchored on every branch, and a no-op replace in stock transfers is removed.

## 1.29.7

- The root `package.json` no longer lists any `scripts`: how to lint, test, build, run the browser tests and publish the Console now lives only in `.github/workflows/`. Messages, the in-app wiki and script headers no longer tell people which commands to run.
- `README.md` is now a short overview. `AGENTS.md` and `CLAUDE.md` added for AI coding agents.

## 1.29.6

- `scripts/e2e-summary.mjs`: the run summary table also names each failed check's screenshot.

## 1.29.5

- Shop: the filters (price slider, options) no longer disappear and come back each time the list reloads. A handle being used stays where it is and keyboard focus is kept.

## 1.29.4

- Tests: `tests/e2e/run.mjs` records which stage failed and the Console results are saved too; `scripts/e2e-summary.mjs` turns them into the GitHub run summary. `scripts/setup-hooks.mjs` (git hooks and the secret scanner) is added.

## 1.29.3

- Console: the page no longer asks for every store's status at the same moment (three at a time), and the Console starts at most two wrangler programs at once. Before, a list of many stores could use up all the browser connections and the processor, and other screens stayed blank for half a minute.
- Tests (Console): the made-up stores answer their status at once instead of starting wrangler; screens are watched until they draw, even when the page loads itself again; the WhatsApp credits check loads the page before opening the store; the restaurant journey no longer needs the dish photos from outside the project.

## 1.29.2

- Console: while "Open admin" waits for the store, the new tab says "Signing you in to the store admin…" instead of staying blank.
- Tests: the subscription check no longer depends on clicking a link the page may already have left, and the price slider check refocuses the handle after the list settles (both were timing-dependent on slower machines).

## 1.29.1

- Tests: the restaurant journey section left the browser at phone size, which broke the next section (subscription). It now restores the desktop size.
- The Console Setup screen no longer hangs when Cloudflare cannot be reached: the two `wrangler` checks stop after 8 to 10 seconds and report "not connected".

## 1.29.0

- **Sign in as (store).** The store admin can work as any of their own people: team members, branch managers, warehouse managers, cashiers and pharmacists. Each kind appears only when its feature is switched on, and people whose access was removed are not listed. Find it under the people icon in the admin sidebar, or "Sign in as…" on the Team page. A bar at the bottom of the screen says who you are working as and has "Return to my account".
- **Open admin (Console).** The Console's store page has "Open admin": owners, admins and sales partners are signed in to the store as its admin through a one-time code (valid two minutes, single use, kept out of the address bar).
- Safety: a "sign in as" session cannot start another, cannot change the person's password or profile, and everything done in it is recorded in Activity with who was really behind it ("done by the owner", "done by Support: …"). Sign-ins last as long as a normal staff sign-in (30 minutes idle); the owner's own sign-in is kept for "Return to my account".
- Stores must use Update database (migration 0025). The Console creates the table by itself if it is missing.

## 1.28.3

- **Requesting, sending and receiving stock** now show the whole product list to pick from (30 at a time, "Show more" for the rest). The search box only narrows it. Added products are marked "Added".
- When requesting or sending a transfer, every product shows what the warehouse has ("12 available at the warehouse" or "Out of stock at the warehouse"), so you can see what is worth asking for.
- Fixed: owners creating a transfer saw "No product matches" because no place was chosen; the list now follows the From place.

## 1.28.2

- **Place search on the map.** Branch and delivery location maps have a search box: type an area or address, pick a result, and the pin moves there (OpenStreetMap search). Tapping the map still works.
- **Stock request, transfer and receive:** the product search list stays open after you add a product, shows "Added" on the ones you picked, and closes with "Done searching".
- **Video link field** is now full width in the product form.
- **Category image** can be uploaded as well as pasted as a link, like the other image fields.

## 1.28.1

- Restaurant stores: the Menu tab now sits after Products, so the Products section opens on the product list.

## 1.28.0

- **Restaurant type.** The Console can mark a store as a restaurant (Store → Subscription → Restaurant, or tick Restaurant / pick the "Restaurant & cafe" look when adding a store). A restaurant sells a menu: dishes are Available or Not available, with no stock numbers.
- **Menu page** in the store admin: switch dishes on and off, mark all available, and open or close the kitchen ("Taking orders"). Closing stops new orders straight away.
- **Ready time.** The store sets "Ready in about N minutes"; shoppers see it at checkout.
- Storefront shows "Not available now" and "Add to order". Importing products in a restaurant makes every dish available.
- Limits: branch stock is not supported together with the restaurant type; till, reports and the dashboard still show stock wording. Stores must use Update database (migration 0024).

## 1.27.0

- **WhatsApp delivery reports for the shared number.** Meta allows one webhook address per app, so with one sending number only one store would hear whether its messages were delivered. Now Meta reports to the Console (`/wa/webhook`), which checks the report with the app secret and passes each store only its own part. A message that fails gives its credit back on every store, not just one. If a store cannot be reached the Console answers "try again" and Meta sends the report again later.
- **Setup → WhatsApp messages → Delivery reports:** the address to give Meta, the app secret, the check word, and when the last report arrived. The Console must be reachable online (the online Console, or `CONSOLE_PUBLIC_URL`).
- **Confirm the order on WhatsApp.** The order-confirmed message now has a "Confirm order" button. When the shopper taps it, the order goes from pending to confirmed in the shop (only from the number that was messaged, only once, and only for shoppers who ticked the box). The tap reaches the right store through the Console, like the delivery reports. Create the template in Meta with this button (quick reply) and the new wording shown under Setup; the old approved wording does not have the button.
- Every message now carries its store's short name. The Console writes it when you turn WhatsApp on for a store (turn it on again, or add credits, for stores that already have it on).
- A store with its own number still works as before: set its own webhook address and check word under Environment.
- Stores must update and use **Update database** (migration 0023).

## 1.26.0

- **WhatsApp order messages, paid with credits.** The service provider switches WhatsApp on per store in the Console (Store → Subscription → WhatsApp messages) and records each top-up: amount paid and credits added (one credit = one message; the price of a credit is set once under Setup → WhatsApp messages). Credits never expire: what is left at month end carries over, and the store's WhatsApp page shows credits left, carried over, added and used this month, with the message log and credit history. Shoppers tick "Send me order updates on WhatsApp" at checkout; the shop then sends order confirmed, shipped (or ready for pickup) and delivered messages through the WhatsApp Business Platform from the service provider's number, using one credit each. A message that cannot go out, or that WhatsApp reports as failed, gives its credit back; with no credits the message is skipped (emails still go out). Online (JazzCash) orders send their confirmation only once the payment is confirmed. The Console's Setup page lists the Meta setup steps and the message templates to create; each store needs its WhatsApp settings (token, phone number ID, app secret, check word) under Environment, and the webhook address `/api/whatsapp/webhook` set in Meta. **Stores must update and use "Update database" (migration 0022).**

## 1.25.0

- **Bigger maps.** Every map pin picker (branch form, shopper delivery) has an Expand button that opens the same map full screen, with Done to go back. Branch delivery radius is drawn as a circle: the branch form shows the circle live while you type the radius, and shoppers see every branch with its delivery area (a branch with no radius delivers anywhere, so it has no circle).
- **Online (JazzCash) orders are not "placed" until the payment is confirmed.** The order page says "Finish paying to confirm your order" (or "Payment not completed") instead of a green "Order placed!"; the shopper's confirmation email and the branch notice go out only when JazzCash confirms the money; coming back from JazzCash shows the order again with Pay now; a JazzCash answer whose signature or amount does not match leaves the order unpaid and says so. **Bank transfer:** under Settings → Bank transfer the store enters its account, other ways to pay (Easypaisa) and where receipts go; shoppers see them with copy buttons at checkout, on the order page, in My orders and in the order email, with a WhatsApp or email button that carries the order number. **Time slots on a phone:** the chosen time shows on top, days sit in a grid that is never cut off, and times are big tap rows. No database change.

## 1.24.1

- Simpler admin: the 30-link sidebar is now eight sections (Home, Orders, Products, Places and stock, In-store, Customers, Reports, Settings) plus Help, with each section's pages as tabs. Anything a store has not switched on, or a person may not open, is not listed; a section with one page left shows no tabs. Home has a self-ticking "Set up your store" guide that only lists steps the store has, a new branch stays open on its Staff tab so setup is one flow, and Help search now finds guides despite a typo. No database change.
- **Discount limits at the till, and a calmer till screen.** Under Till (POS) → Discounts the owner sets the most the till can take off a bill (nobody goes past it, not even with the manager PIN) and can give single products their own limit, or 0 for a product that must never be discounted. The bill's discount can only come off the products that allow it. The cashier's own limit and the manager PIN above it work as before. On the till the discount has its own panel (quick percentages up to what that cashier may give, an exact percent or amount, the customer's saving and the new total as you type, and a plain reason when something is not allowed). Customer and coupon moved to their own button, the cart shows who the sale is for, the Pay button shows the amount, and product pictures no longer get squashed. Stores need an update and Update database (migration 0021).
- **Time slots are switched on by the service provider, in the Console** (Subscription → Features and limits → Time slots), like Branches and Warehouses. While off, the Time slots page, its menu link and the order column are not shown in the admin, and the store cannot turn them on itself. The weekly setup and bookings are kept when switched off. Stores need an update for this (new store code; no database change).
- **Console only (no store update):** On a phone the tab rows (store, Billing, People, Access) are one dropdown instead of a sideways strip. The month arrows on Commissions line up with the dropdown. The Console tests now also check alignment, spacing and phone layouts, and check the commission figures for two sales partners, an admin and the company against hand-worked numbers, and that a store the owner set up is invisible to admins and sales partners and left out of their figures. The agreement and invoice side panels use the full height. The invoice side panel has two tabs, Invoice and History (a timeline, newest first). the Billing page is redesigned: summary tiles, tabs for Invoices, Needs an invoice and Cloud costs, an invoice list that puts overdue first ("Overdue by 9 days"), filters with counts, search, twelve rows at a time and a Record payment button on each open invoice. Invoices and receipts have a new layout (letterhead with Due or PAID, Billed to and Details panel, items table, bold total, payment box); the same layout is used for the preview, the printout and the email. The Marketing tab keeps a long list short: one line per request, filters, search, details in a side panel. A payment noted in Billing reaches the store's Marketing page at once. Activity, Audit trail, Approvals, Contracts and Commissions use the same filtered one-card list. Each contract row has the same shape (store and who brought it in, signers, one status, one action). Commissions show the money flow and per-store maths. The Agreements page shows the agreement in a side panel from a Show agreement button.

## 1.24.0

- **The Console is now a React app**, like the shop and admin, with the same screens, links and keys: Overview, Side by side, Add a store, Setup, Caches, Billing, Commissions, Contracts, Activity, Approvals, People, Access, Agreements, Sign-ups, the "Do anything" search and the free-account page. Emailed links, signing pages and sign-in work as before. It is built with `npm run build:console` (the server does this on start if the build is missing, and the cloud container image builds it too).
- **The Subscription tab of a store is redesigned.** One card shows the status, days left, a bar and the renew buttons (+1, +3, +6, +12 months, or pick an end date); under it the history as a timeline, and every feature and limit in a column on the right, each with its own button; Switch off and Delete sit in their own card at the bottom left.
- **The website (estoreops.app) is redone.** A clearer header with Sign in and Start free (and a menu on phones), a strip of what it already connects to, a questions section, a contact section, and a footer with columns. New pages for pharmacies, grocery, fashion and electronics. For search engines: a proper title and description per page, canonical addresses, share cards, structured data (organisation, software, questions and breadcrumbs), a sitemap with every page, and web-app icons. Contact is now `support@estoreops.app`, with links to Facebook and Instagram (`estoreops.app`).
- **Commissions are worked out on what each store paid us in the month** (its paid invoices), not on the store's sales, so no store has to be asked and the figures come straight from the Console.
- Fixed: `npm run site:build` could hang on start; it no longer does.
- Security: updated packages so `npm audit` reports 0 vulnerabilities (React Router 7, Vite 8, plus fixes in cross-spawn, ws and wrangler). No store update is needed.

## 1.23.1

- **Adding time slots takes one click, not a form.** *Weekly slots* now opens with one line you read like a sentence: pick the days, then "Open from 9 am to 5 pm in 2-hour slots, up to 10 orders each". It says what it will add ("Adds 24 slots: Mon–Sat, 9–11 am, 11 am–1 pm...") and *Add to week* does it. Every slot then has its own − / + for the order limit and a ✕ to remove it, right in the week; *Close this day* clears a day. The side panel form is gone. Slots that overlap ones you already have are skipped, and the line says how many.

## 1.23.0

- **Time slots for every store.** The owner sets up weekly delivery or pickup windows in **Admin → Time slots** (each with its own limit of orders, notice needed, days shown, days off). Shoppers pick a day and a time at checkout; full slots show as *Full* and *Only 2 left* warns before they run out. The server keeps the limit even when two shoppers pick the last place together. The slot is shown on the order confirmation, the shopper's order, the order email, the admin order and the admin order list. Off by default, so nothing changes for a store that does not turn it on. **Stores need this update, then Update database (migration 0020).**

## 1.22.2

- **Stores list is easier to scan.** A store that needs something now shows a *Needs attention · 2* button (red when its subscription has ended, amber for things due soon, blue for tips) and a colour bar down the row's left edge. Press the button to unfold the list of what to do, each with its own button. Stores with nothing to do stay plain.
- **Admin Settings: the Danger zone is no longer covered by the Save bar**, and it lays out as a title, text and button on desktop and phone.

## 1.22.1

- **Commissions has its own page** (Money and contracts, next to Billing, also in "Do anything"), so Billing is back to invoices only. A sales partner sees it as "My commission". The month picker sits in the page heading.

## 1.22.0

- **Who brought a store in is shown on every contract**, for admins as well as sales partners: Contracts (and the list of stores without a contract) has a *Brought in by* column with the name and whether they are a sales partner, an admin or the company, and the contract panel starts with who brought the store in and how its commission is shared.
- **Contract details now say who gets the commission.** New fields: the company's monthly cost of running the store, and the share (%) for whoever brought the store in. A worked example (a Rs. 100,000 month) updates as you type. Neither is written in the contract wording.
- **Billing → Commissions**: pick a month and see the store sales, commission, company cost, what is left to share, a bar showing the split, *Who gets what* for each sales partner and admin, and every store's row. The company cost comes off first, then the share. A sales partner sees only their own share. Sales are read from each store, so no store update is needed.

## 1.21.6

- **A free account can remove a store that never finished and try again.** When a set-up stops midway, the customer's page says so and offers "Remove this and try again" (with a confirmation). It removes only what was started for that store, and only when the store never went online and belongs to that person. Before, a failed set-up locked them out: the one-store limit and the taken name meant only support could help. The removal shows in Activity.

## 1.21.5

- **A set-up shows what is happening while it runs.** The home page lists the stages (database, pages and tables, admin account, free month, going online, web address, login email) with a tick for each finished one, a spinner on the current one, and how long it has been running. It checks every 2 seconds, and says the database is the slowest part. Before, nothing moved until the store was ready.
- **A store name that is taken is refused straight away**, in the create panel ("That store name is already taken. Please choose a different one."), not minutes later in a failed set-up. It never names the other store.

## 1.21.4

- **Free-account stores get their own web address** under the platform's domain (when the domain and Cloudflare token are saved in Setup), the same as stores made in the Console. Before, they only got the platform's default address, or none if that could not be read.
- **Activity shows every step** as it happens (database, tables, admin account, free month, going online, web address, login email), in plain words, and refreshes itself while a set-up runs. A set-up that nothing is running any more shows as a problem instead of "Working" for ever; a failed one says why.

## 1.21.3

- **The free-account page is rebuilt on the Console.** Same sidebar, light/dark mode, cards, side panel and toasts as the Console. Home shows the free-month countdown, a "get your store ready" checklist that ticks itself (products, categories, promotions), usage against the plan, and copy-link and WhatsApp share buttons. Activity tells what happened in plain steps.
- **Fixed:** the page showed the word "null" while a store was being set up, and offered "Create your store" again after a reload. A running set-up is now remembered by the server and shown again on reload, and a second create is refused while one runs.

## 1.21.2

- **Sign-up link fixed to say what is wrong.** The website's "Start your free month" link opens the Console sign-in page on "Create a free account". When sign-up is not switched on (the Turnstile keys were not given to `npm run cloud:console-sync`, or `SELF_SIGNUP=off`), the page used to show only the sign-in form with no explanation; it now says new accounts are not open at the moment. Checked in a real browser: the link opens the sign-up form, the form sends the hidden field, the timer and the bot-check token, and the emailed-code step follows.

## 1.21.1

- **Free sign-up is now a one-month trial.** A store made from public sign-up gets 100 products, 5 variants per product, 5 categories and 2 promotions (was 1,000 / 25 / 10 / 10), and runs for one month, fixed. The person sees the end date and how to contact support to keep it; only the service's team can extend it.
- **The website has a sign-up link.** The estoreops.app homepage now leads with "Start your free month", which opens the Console sign-in page on "Create a free account"; "Sign in" and "Talk to us" stay. Needs `npm run site:deploy` and `npm run cloud:console-sync`.

## 1.21.0

- **Marketing.** Admin → Marketing: the owner asks for ads on Facebook, Instagram and TikTok (goal, what to promote, places, budget, days) and sees the price with the service fee. In the Console, store → Marketing gives a ready campaign (tool settings, daily budget, tracked link, ad texts, rules) and four buttons: send the invoice, payment received, ads started, finish with results. The owner is emailed at each step and reads the results on their page. Stores with waiting requests show in Needs attention. Needs the store's database updated (migration 0019). The service fee is 20%, or `MARKETING_FEE_PERCENT` on the store.

## 1.20.0

- **A customer's own domain.** Store → Address → "Customer's own domain": add `shop.theirbrand.com`, see the one DNS record the customer must add, email them the steps, check, and the store switches to the name and emails the owner when it works (a background check runs every half hour for a week). Uses Cloudflare for SaaS; see the README for the one-time setup and token permissions.
- **Bot check on free sign-up.** The sign-up form now uses Cloudflare Turnstile, a hidden field and a speed check, and every try is recorded. **Console → Sign-ups** (owners and admins) lists them with the result, email, network address, country and provider, so bots can be identified. The earlier hourly cap, 1,000-account cap and 300-free-store cap are gone; one network can make at most 20 accounts a day as a backstop. Sign-up stays closed until the Turnstile keys are given to `npm run cloud:console-sync` (`--turnstile-site-key`, `--turnstile-secret`), which also adds the new sign-up log table.

## 1.19.0

- **Free stores people make themselves.** The Console sign-in page now has "Create a free account". After the emailed code the person gets their own page: make one store (name and starting look, no approval), open it and its admin, and read an activity list in plain words. A free store has 1,000 products, 25 variants per product, 10 categories and 10 promotions, with couriers, branches and team logins left off. They can see only their own store, never other stores or Console screens, and nothing they read names the services behind the platform. Sign-ups are rate limited. Run `npm run cloud:console-sync` once (adds the members table) and update stores to get migration `0018`.
- **Variants per product can be limited** per store (Console → store → Limits → Variants per product). The store refuses a product, or an Excel import, with more variants than the plan allows. Blank keeps the usual 100.

## 1.18.0

- **Price filter is a range slider.** The shop's price filter now has two handles you drag (or move with the arrow keys, Home and End), with the two prices above it as numbers you can also type. The slider follows the shop's own prices, so the cheap end where most products sit is not squeezed by one very expensive item. The old one-tap price ranges and the Go button are gone.
- **Banner patterns.** Appearance → Colours has a new **Banner pattern** (waves, rings, grid, dots, rays, stripes) drawn over the banner colour, and the ready-made looks now each come with one. Stores keep their present plain look until they pick one.

## 1.17.0

- **Videos on promotions and bundles.** A promotion (sale, bundle or offer) can have a video, set in the promotion form under **Video**: an uploaded clip or a YouTube or Vimeo link. It plays with the offer on the Offers page. Run migration `0017`. Excel import and export do not carry videos.

## 1.16.0

- **Promotional videos.** A product can have a video under its photos, and each home banner slide can have a silent looping background video. Upload a short MP4, WebM or MOV clip (up to 25 MB), or paste a YouTube or Vimeo link, which plays inside your page without using your storage or bandwidth. Banner videos are skipped for visitors who asked their device for less motion, and the banner picture shows while the video loads. Only your own uploads and YouTube or Vimeo links are accepted. Run the new migration (`0016`) when you update. Excel import and export do not carry videos.

## 1.15.0

- **Stores with only branches can turn on stock tracking.** Admin → Branches has a new **Turn on stock tracking** button. It gives the Stock area (receive a delivery from a supplier, count, write off, expiry dates, history, and the Expiry and Write-offs reports) with each branch as its own place, without needing warehouses. Branch managers get the same Stock screen. Without warehouses there is no Transfers tab. Once tracking is on, stock numbers can no longer be typed into a branch (the branch stock list becomes read-only and says where to go), and it cannot be switched off again, because the history and expiry batches would stop matching the numbers. Stores with warehouses are unchanged. The Excel sheets for warehouses, stock levels and opening stock still need warehouses.

## 1.14.5

- **A stock count that finds fewer items than recorded now waits for the owner** when the missing items are worth more than the write-off limit (Stock → Settings; with the limit at 0, every shortfall waits). Before, a branch manager could lower the stock by "counting" it, with no approval. The stock stays as it is until the owner approves in the **Write-offs & counts** tab (the tab was called Write-offs). Finding more than recorded, a small shortfall, and anything the owner counts are still saved at once. An item with a count waiting cannot be counted again until it is decided. The "write-offs waiting" notice on the Losses report counts only write-offs.

## 1.14.4

- **Branch managers see the warehouses when they request stock.** The "Ask which warehouse?" list was empty for a branch manager because the list of places was only sent to the owner. It is now sent to every stock login (a warehouse login can also pick where to send stock).

## 1.14.3

- `npm run cloud:console-sync` retries every call to Cloudflare (storage, database, migrations, secrets) when the connection drops ("fetch failed"), and says it is the connection, not a permission, when that is the reason.
- `npm run cloud:console-sync` no longer depends on the exact wording of `wrangler whoami` to decide you are signed in (newer Wrangler versions word it differently), and when it still cannot tell, it shows what Wrangler said.
- **Minimum and "top up to" numbers are saved.** The Stock screen sent them under names the server did not read, so every save stored 0 and still said "Minimums saved". Fixed, with a test that types the numbers on the screen.
- The branch form says what "Start this branch with the stock the products show now" does (it copies the product numbers once; stock received at a warehouse is not included). The product list explains, in stores with branches, that stock is what the branches hold and that warehouse stock is moved to a branch with a transfer.
- In a store with branches (or warehouses) the product form no longer shows a greyed-out "In stock" field, for variants or for a single item. The branches hold the stock, so the form says so and links to Branches (or Stock).

## 1.14.2

- **Flash sales: the last item can no longer be sold twice.** Checkout used to read the stock first and subtract it later, so two shoppers buying the last piece at the same moment could both succeed and stock went below zero. The stock is now checked inside the same step that saves the order; the second shopper is told "Only 0 left" and nothing is saved for them. Two orders drawing the same order number at the same moment no longer cause an error for one of them. The "Only N left" message no longer ends in empty brackets.
- `npm run test:load` is a flash-sale load test (see "Flash sales and campaigns" in the README).
- **Import is one page.** "Move from another shop" is no longer a separate menu item: the Import page has a switch at the top, "From an Excel file" or "From another shop (Shopify)".
- A team member who may not open Reports no longer sees "Dashboard" in the menu (or in the quick-search); they land on the first page they may open.
- Console overview: what needs doing for a store (renewal, update, address, large-shop mode) is shown on that store's own row, with its button, instead of one long "Needs attention" block above the list. The list can also be sorted "Needs attention first".

## 1.14.1

- The contract form shows how the monthly charge adds up (each item as rate × quantity, then the total), and clause 2 of the standard store contract says the same, so every signer can see how the figure was reached.
- The online Console no longer forgets a change when the database is briefly unreachable: a refused save stays queued and is retried (after 1, 2, 5, 10, then every 30 seconds), and what is still waiting is saved before the container stops. A single change the database keeps refusing is set aside after five tries and logged, so it cannot block the ones behind it.
- The "Your stores" list is gone from the sidebar (stores are in the Stores screen).
- The online Console image is smaller and built in layers, so pushing it to the registry is less likely to time out.

## 1.14.0

- **Pakistani phone numbers are formatted as they are typed**, in every phone field of the shop and the admin (checkout, sign-up, account, order tracking, addresses, branches, warehouses, staff, till customers, prescriptions, footer) and of the Console (contract form, support contact). `03001234567` becomes `0300 1234567`, a landline `042 35123456`, and `+923001234567` or `923001234567` becomes `+92 300 1234567`. The WhatsApp field in Settings always shows `+92 …` and still saves digits only. Orders and loyalty still match a number however it was written.
- **Contract form limits.** Every field of the contract details form has a limit that is shown in the form and enforced by the server: name 80, address 200, item name 60, at most 12 items, rate up to Rs. 10,000,000 with 2 decimals, quantity up to 10,000, commission 0 to 100, trial up to 365 days, start date within a year back and two years ahead, contract at most 10 years. Letters cannot be typed in number fields, and the owner's phone must be a complete Pakistani number.
- *Replace with the current text* on a contract is now called *Remake from the standard wording*.

## 1.13.0

- **Contract details form (Console).** Making a contract for a store (the *Make the contract* and *Write a custom contract* buttons, and the last step of *Add a store* for admins and sales partners) now opens a side panel for the store owner's name, phone, CNIC or NTN and address; the package (a list of items, each with a rate and a quantity, whose total is the monthly charge); the commission on sales in percent; and the timeline (start date, optional trial in days, optional end date). The monthly charge is worked out as you type, and the server checks everything before the contract is made. The figures are written into the contract and are covered by its fingerprint.
- **A real store contract text** replaces the placeholder: it says what the admins and the sales partner agree to for the store (service, package, commission, start/trial/end, invoices, data, confidentiality, handover, ending, liability, law).
- **Sales partner agreement** rewritten with the standard protections for both sides: independent role, confidentiality with exceptions and a time limit, honest dealing, no side payments, conflicts of interest and anti-bribery, keeping the business you bring, security reporting, ownership, what the Company promises, ending, remedies and general terms. Partners are asked to accept the new text.

## 1.12.1

- Fixed: after switching from dark to light the search box, loading placeholders, heart button and quantity selector stayed dark (a colour set for the dark look was not taken off). Pop-up messages ("Log in to save items") are readable in dark mode.

## 1.12.0

- **Reviews.** Shoppers rate a product (1 to 5 stars) and write a comment from its page; the form opens in a side panel. A signed-in shopper's name comes from their account, a guest types one. A review from someone who bought the product shows "Verified purchase". Limits: 3 reviews an hour and 10 a day per person (account, or network address for a guest), one review per product (a guest once a day), no links in a review. The product page shows the average, how many gave each star, and the reviews (newest, highest or lowest first).
- **Top rated and Most reviewed.** New sort options in the shop, and a "Top rated" source for a home page row (Appearance). The order uses a score that does not let one lucky 5-star review beat a product with many good ones. Product cards show the stars and the number of reviews. Large shops: the search index is rebuilt once (it now holds the score), run Update.
- **Admin → Reviews** lists every review; hide one (it stops counting) or delete it. New permission area "Reviews" (view, edit, delete) for staff. Needs the database update (`0015_reviews`).
- **Product page.** Rating under the title that jumps to the reviews; "Save Rs. X · N% off"; photos open large (arrows, keyboard, click to zoom) with a "1 / 6" counter and arrows on desktop; a slim bar with the price and "Add to cart" when the main button has scrolled away (desktop); delivery notes under the button; descriptions typed with new lines and "-" lines show as paragraphs and bullets; breadcrumb ends with the product; search engines get the name, photos and star rating.

## 1.11.1

- Team: the Permissions panel now lists only the modules the store has switched on (Messages, Couriers, Branches and warehouses are left out while off). Permissions already given for a module are kept if it is switched off and on again.

## 1.11.0

- **Team: staff logins with their own permissions.** The service owner switches the team on per store in the Console (Team card) or with `customer.mjs team`, with the number of staff the plan allows. In Admin → Team the owner adds staff (the login is emailed, the staff member chooses their own password within 48 hours; a new invitation can be sent only once the last one has expired), opens **Permissions** on a row to choose what each person may view, edit and delete (product edits are split into details, prices, variants and stock), and can revoke access at once, give it back, or remove the login.
- The server checks every admin request against the staff member's permissions (revoking takes effect immediately); Team, Payments, Sales tax, FBR, the till, prescriptions and clearing data stay with the owner.
- An invitation link lasts 48 hours; a new one can be sent only after it has expired.
- **Settings → Emails to customers:** a switch for each event (order placed, confirmed, shipped, delivered, cancelled, returns, welcome, upcoming products) and one to stop all of them. Password links and staff invitations are always sent.
- New email *Staff invitation*. A database update adds the team tables.

## 1.10.2

- **Fix: every colour dot looked the same grey.** Colours added in bulk in Filters were saved with a grey placeholder, and the shop showed that placeholder for each one. New colours now get their real shade from the name (Ivory, Navy, Dusty rose), and a database update clears the placeholder already saved so the shop reads each colour from its name. A shade you picked yourself is never touched.
- **Guest orders also join at login.** A guest order placed after the account was made, with the same email and the same phone, shows in My orders the next time the shopper logs in (sign-up and adding a phone already did this).

## 1.10.1

- **Fix: empty grey dots under product names.** A colour now shows its real shade (the one you pick, or read from names like Ivory, Navy or Light blue). A colour whose shade is unknown shows no dot.
- **Fix: the Place order bar at checkout** was pushed to the right with a gap on its left. Old admin styling leaked into the shop; the unused admin bar styling is removed.
- **Fix: phone numbers must look like phone numbers** (7 to 15 digits; a 03 mobile must be 11 digits). An 18-digit number is refused at checkout with an example, instead of being saved and shown on the confirmation.
- **Guest orders join the account** when a phone is added to the profile later, as well as at sign-up (same email and same phone).

## 1.10.0

- **8 new shop templates:** bridal and lawn wear, mobile and gadgets (dark), pharmacy and health, books and stationery, bakery and food, marketplace style, single product shop, editorial lookbook (17 in all).
- **3 new home page styles:** one hero product (words beside a product you choose), category sidebar (a category list beside the page on wide screens) and lookbook (a tall picture, big category photos).
- **Seasonal looks:** Ramadan, Eid, Independence Day and Black Friday, with suggested dates. The shop wears the season between the two dates and then goes back by itself; the saved look is not changed.
- **Phone bottom bar setting:** bar, floating or off (Appearance, Header and menu).
- **Fix: a shop with a dark background of its own** (like the new gadgets template) showed pale category tiles and panels. Its tints now come from its own background.

## 1.9.2

- **Fix: update failed with "The entry-point file at src/index.js was not found".** A store made by an older version kept an old path in its Cloudflare settings file. Update now points the app file and shop folder at where they are today before it publishes.

## 1.9.1

- **Messages in the shopper area match the admin.** New message is a top-right button in the page title and opens a side panel with Cancel and Send message pinned at the bottom; the list uses the same rows as the admin's Messages.
- **Fix: Change password panel.** Its Update password button is pinned at the bottom of the panel with Cancel.

## 1.9.0

- **Shopper account redone in the admin's style.** `/shopper` now uses the admin's layout, type sizes and spacing (dark side menu with sections, top bar with breadcrumb, page title with a one-line explanation, stat tiles, quick links, bottom tabs on a phone) in the store's own colours and fonts, and the content uses the full width. Overview has Orders, Spent and New replies tiles, a note when the store replied, the latest order, address, messages and details. Profile and Preferences sit in two columns.
- **Account buttons where the admin has them.** Profile and Preferences use the admin's sections and save bar (Save, Discard, "All changes saved"); Add address, Add an order, New message and Change password are top-right buttons in the page title, and Add an order and Change password open in a side panel. The breadcrumb in the top bar of the shopper area and the admin is now vertically centred.
- **Fix: Console loading shapes in dark mode.** The grey placeholders shown while a Console page loads were white in dark mode; they now follow the Console's colours. Console only; stores need no update.
- **Fix: shop header gap.** Leftover styles from the old account page widened the avatar's box in the header and pushed the cart icon away; removed. The search box is wider on large screens so longer placeholders fit.
- **Fix: broken tags.** A rename had turned some `<a>`, `<b>`, `<i>` and `<span>` tags into made-up names (`<value>`, `<item>`, `<index>`): help-article links, report bars, the keyboard-shortcut plus sign, the proof-photo link and some labels did not work or show. All restored, and a unit test now rejects any non-HTML tag name.

## 1.8.1

- **Console polling settings.** New `console/console.config.json` holds how often the Console page checks for news (running tasks now every 5 seconds). Console only; stores need no update.

- **Fewer job status calls.** The Console asks a running job for news every 5 seconds instead of about every half second.
- **Dark mode loading shapes.** The grey placeholder shapes shown while a page loads had a white shimmer in dark mode; the highlight now follows the store's colours.

## 1.8.0

- **Messages (Inbox) extra.** Logged-in shoppers write to the store from *Account → Messages*; staff answer in *Admin → Messages*. Switched on per store from the Console, with a "keep closed conversations N days" setting. No email, unread counts only. Shoppers say what it is about (order, product, other) and get an automatic first reply, which the Console can reword per topic. Migrations `0011_inbox.sql`, `0012_inbox_auto_reply.sql`.

- **Shopper account as a console.** `/shopper` (the old `/account` address redirects there) is now its own screen (no shop header or footer): a side menu (Overview, Orders, Messages, Points, Saved, Addresses, Preferences, Profile) in the store's own colours, fonts and dark mode; on a phone it becomes a bottom bar (Overview, Orders, Messages, Saved) with a More panel. Overview shows orders, spend, new replies, the latest order, default address and details.

## 1.7.3

Readability, then three changes to how pictures, signatures and store changes work.

- **Airbnb lint rules.** `npm run check` now uses the Airbnb rule set (ESLint 9) with Prettier for layout. The few places where this project differs are listed with reasons in `eslint.config.js` and the README. About 1,000 older spots still break some rules; they show as warnings (the "cleanup backlog").
- **No more one-letter names.** About 8,700 single-letter variables, parameters and Console globals were renamed (`e`→`event`, `p`→`product`, `h()`→`createNode()` ...). The rename was done by script, so some names are generic (`item`, `value`, `result`); improve them as you touch the code.
- **Storefront / admin / shared in both apps.** `api/` and `web/src/` are each split into `storefront/` (the shop), `admin/` (the back office) and `shared/` (used by both). Lint fails if storefront and admin import each other, or if shared code imports either. React code inside each side is grouped by kind: `pages/`, `components/`, `hooks/`, `context/`, `api/`, `lib/`, `styles/`.
- **Shared code announces changes.** The subscription middleware no longer imports the shop's search index; it calls `changeHooks`, and `api/index.js` connects the index.
- **Pictures typed as web addresses are copied into R2 when saved** (products, categories, the store's look) and served from our own storage and Cloudflare's cache, so they cost nothing per view and do not depend on another server. Safe by design (public https only, redirects checked, size and type checked). A picture that cannot be copied stays as typed and the save reports it. The migrate screen's copy routine can copy any public address with `all: true`.
- **Agreements, contracts and handovers are signed by email, not in the Console.** The signer gets the whole text and a single-use link (7 days); the link opens a page without Console sign-in; typing the name there signs. The record keeps the email address, time, address, browser, text fingerprint and "by email"; the signed copy is emailed to the signer and to us. A new sales partner is emailed the agreement when added. Signing inside the Console is refused. Needs email set up and the online Console (or `CONSOLE_PUBLIC_URL`).
- **Adding or updating a store needs a code emailed to you** (6 digits, once, 10 minutes, 5 tries, tied to that exact request). Needs email set up.
- **Workflow of a requested store:** a "Show workflow" button on set-up requests (Approvals and My requests) opens a flow chart in the side panel: requested, approved by the admins, contract signed (who signed, who is pending), store built, live.
- **Stores an admin brings in belong to the admins of that moment:** later admins do not see the store, its contract, invoices or activity, and do not sign for it. The admin it belongs to can invite another admin, who joins only by accepting (Contracts, "Invite another admin"). The owner still sees everything.
- **Excel import copies pictures to R2:** web addresses in an import file are copied into the store's R2 like pictures saved on screen (up to 40 per import; the rest stay as typed with a warning, `POST /api/admin/migrate/images` copies them later).
- **Workflow of a handover:** the contract panel has a "Show workflow" button on a handover (and on each finished one in its history). The chart shows the proposal, the partner giving the store up (signs by email, or an admin attaches their agreeing email if they have left), the partner taking it, the admins, and the change of hands.
- **Emailed code** now also guards switching a store off, deleting it and changing its settings.
- **Console browser tests** (`npm run e2e:console`, also part of `npm run e2e`): every screen, roles, agreement and contract signing by email, the 6 hour wait, the emailed code, add-a-store waiting for its contract, the store workflow chart and caches.
- **A store is built only after its contract is signed** (for stores not set up by the owner): the request waits, the signers are emailed, and the set-up starts when the last one signs.
- **Contracts:** one list of everyone who has to sign (signed or pending), per-person *Email* buttons that respect the 6 hour wait, "Email me" only for people who still have to sign, and the screen refreshes itself when someone signs on another device. The signed copy email is formatted and shows who has signed and who is pending.
- **Caches screen** (owners and admins): see what the Console and each store remember, invalidate one store's data version, and delete or empty its shared-cache (KV) answers.
- **Fix:** in the Console, turning prescriptions on or off in the Prescriptions panel no longer throws an error in the browser console (it called a function that did not exist; the setting itself saved correctly).

## 1.7.2

Folder layout and file sizes. Nothing changes for shoppers or admins.

- **Tests have their own folder.** `scripts/test-*.mjs` moved to `tests/unit/*.test.mjs`, the browser tests to `tests/e2e/`, and `npm test` now runs every unit test in one go (the search-index test runs on SQLite and on Postgres). `test:*` commands still work.
- **`api/services` is grouped by feature.** The 35 loose files are now in `orders/`, `accounts/`, `products/`, `fulfilment/`, `pos/`, `reports/`, `rx/`, `loyalty/` and `store/` (one naming style, `index.js` as each folder's front door). `reporting/` is now `taxReporting/` so it is not confused with `reports/`.
- **Big files split by topic**, parts of 30 to 400 lines each (about 40 other files are still over 450 lines, mostly e2e test sections and the Console page scripts; they are not split yet): the till (`pos/`, 10 files), reports (`reports/`, 10 files), the operator tools (`scripts/lib/ops/`, 14 files), the Console's back end (`console/server/`, 13 files), the FBR and report screens, and the till screen (`PosApp.jsx` into 7 components).
- **Top-level folders say what they are.** `src/` is now `api/` (the store's Worker). The Console moved out of `scripts/` into its own `console/` folder: `server/` (back end, with `lib/` for helpers only it uses), `ui/` (the page), `migrations/` and `Dockerfile`. `scripts/` keeps the command-line tools and the shared engine. `npm run console` is unchanged.
- **Console on a phone.** Store cards are laid out for narrow screens (the full name, the subscription, then buttons across the width). In Add a store the step list is a strip that scrolls with the page and no longer covers the form. Side by side shows one pane at a time with a Shopper / Admin switch.
- **README has a "Where things live" guide** with the conventions for new code.

## 1.7.1

Code tidy-up. No change to what shoppers or admins see, except the one fix below.

- **Fix:** switching Prescriptions on or off in the Console now raises the store's data version, so the shop's remembered catalogue (and, in large-shop mode, the search index) is rebuilt. Before, a medicine could keep showing the old "prescription needed" flag on listing pages until something else changed. In large-shop mode the listing catches up in about 20 seconds.
- **Removed code nobody called:** `clampInt`, `trackingFor`, `digitsOnly`, `describeOffer`, `orderForEmail`, `provinceList`, `rowRef`, `resetTally`, `usageToday`, `isFlagged`, `colourCount`, `lastFlushError`, `resetForTests`, `hasEnvFile`, `forgetOwner`, `permRoles`, `isTyping`, `modKey`, `loadShopPart`, and the unused `FilterPreview` component.
- **One copy instead of several:** reading a JSON request body (`readJson` in `api/shared/lib/http.js`, was copied into 12 route files), colour mixing for emails and the shop theme (`api/shared/lib/color.js`), text/flag cleaners (`api/shared/lib/clean.js`), `chunk` (`api/storefront/lib/chunk.js`), the filter display styles (`api/admin/lib/filterDisplays.js`), the report maths helpers, the date helpers and paper sizes used by the web pages, and a database helper in the Console (`put`).
- **Smaller public surface:** 109 helpers that were exported but only used inside their own file are now private to that file, so what a module exports is what other files really use.

## 1.7.0

Large-shop mode, for stores with more than about 10,000 products. Small shops are not touched: they work exactly as before.

- **Switch it on per store** in the Console (store → Environment → "Large-shop mode", value `indexed`). Off by default. The Console also makes the store's shared cache (Workers KV) and publishes the store again. Until the first index is ready (a few minutes), the shop keeps answering the normal way, so it never goes without a listing.
- **A ready-made index in the database.** The visible catalog (prices after promotions, stock, filters, launch rules) is copied into `product_index` and helper tables. Listing, search, filters, sorting and paging are done by the database and read only the rows shown (24 per page), not every product. Memory stays small however many products there are, and a new instance of the shop has nothing to load, so there is no slow first visitor.
- **Same answers.** The index is built from the same catalog the normal mode uses, so prices, promotions and launch rules are worked out in one place. A new test (`test:index`) asks 400 random questions both ways (text, category, size, colour, brand, material, price range, sale, promotion, upcoming, every sort, pages) and compares the products, totals and every filter count.
- **Search.** SQLite's trigram full-text index finds any part of a word in any script (Urdu included). Where it is not available the search falls back to `LIKE`.
- **Filter counts** (for big results) are kept in the database and in KV, so the same count is never worked out twice.
- **KV cache.** Search answers and filter counts are kept in Workers KV under the index version, so every instance of the shop and every visit reuses them. Optional: without a CACHE binding, or if KV is down, the database answers.
- **Changes show at once.** When an admin saves a product, price, stock, promotion, category, filter or setting, the index is refreshed right after the response (again if more changes came in meanwhile), and the cache keys change with it, so nothing old is read. Only products whose content changed are written. A scheduled job (every 5 minutes) also refreshes when orders moved stock, and every 30 minutes when promotions or launches exist.
- Limits: an admin's change reaches shoppers on other instances within about 15 seconds; stock on listing pages follows sales within 5 minutes (the product page, cart and checkout always use the real stock). Product names sort by their lower-case form. "Similar products" looks at the same category only. A search or filter that matches thousands of products costs about half a second the first time (measured on SQLite, 25,000 products) and is then kept.
- Tested on SQLite and on the local Cloudflare test server, and on a real PostgreSQL engine (PGlite, with `pg_trgm`): the same 400-question comparison, the refresh, the KV cache and the trigram index. `npm run test:index` runs both. Not tested on real D1, on Neon or on Cloudflare production.
- **The Console warns you.** A store with more than 10,000 products or 30,000 variants (the catalog load grows with variants) shows "has N products. Large-shop mode keeps searching fast…" on the Overview (button: Turn on), and its Environment tab has a Large-shop mode card with a one-click Turn on / Turn off button (it asks first, then saves the setting, makes the cache and publishes). It is never switched on by itself.
- **You can see the index being built.** The large-shop card shows "Waiting for the shop to start building…", "Building the index… N products done" and "Ready: N products indexed, last updated …" (checked every 20 seconds until ready). Turning the mode on now also asks the shop to start building straight away, and while the index is not ready the Console keeps nudging it (at most every 20 seconds) instead of waiting for the 5-minute scheduled job. Checked on the local test server: the status went from waiting to ready within seconds of the first visit.
- **Search covers more.** Besides the name, description, category and filter values, the shop's search (both modes) now also finds a variant's SKU, its barcodes, size, colour and extra options (Material and so on), so typing "red" finds a product that has a red variant, and a SKU or a scanned barcode finds its product. The index is rebuilt once after the update because the text it searches changed. On Postgres, large-shop mode makes the `pg_trgm` extension and a trigram index on the searched text, so `LIKE '%word%'` uses an index and works in any script (best effort: without permission to make the extension, search still works, without the index).
- Also in this version: product photos (see 1.6.9) can now be served from the store's own image address.

## 1.6.9

Photos without the shop's Worker (fewer billed requests):

- **Photo address.** Before, every photo was served through the shop's Worker (`/api/media/…`), so a page with 24 products counted as 24 Worker requests plus 24 R2 reads for every new shopper, and Cloudflare's cache was not used. Now each live store can give its photo storage its own address, `<store>-img.<your domain>` (for example `acme-img.estoreops.app`). Cloudflare's cache serves the photos and the Worker is not run for them. One bucket can have only one such address, so each store gets its own; it is one level deep, so the domain's ordinary certificate covers it.
- **Console, store, Address tab → Photo address → Turn on.** It gives the bucket the address, sets `MEDIA_PUBLIC_URL` on the store and publishes it again. "Turn off" sends photos through the shop again. Needs the Cloudflare token to include "Workers R2 Storage: Edit". It is a risky action and follows the approval rules like the web address.
- **What shoppers get.** When `MEDIA_PUBLIC_URL` is set, public pages and the shop's data (products, categories, orders, returns) carry the new address. Admin pages and everything saved stay as they were, so nothing in the database changes and turning it off needs no clean-up. Prescriptions and bank receipts always stay behind the shop.
- New uploads are saved with a one-year cache header. Photos uploaded before keep working: Cloudflare caches images by file type, and browsers keep them for a year as before.
- New test `test:media`.
- Not changed: the shop's own files (the React app) were already served without the Worker. A store's photos uploaded before this version are not moved.

## 1.6.8

Big stores (thousands of products, thousands of shoppers a day):

- **A sale no longer empties the shop's memory.** Checkout, paying, order tracking and the till (sales, refunds, holds, shifts) no longer move the store's data version. Before, every sale threw away the cached catalog, so the next shopper waited while the whole catalog (about 0.7 seconds and 100,000 database rows at 25,000 products) was read again, and a busy store did that all day. Changes an admin makes (products, prices, stock, promotions, categories, filters, settings) still show at once. Listing pages may show stock up to 30 seconds late (`CACHE_TTL_SECONDS`); the product page, the cart and checkout always use the real stock.
- **Search answers are kept.** The same question (the home page, a category, a popular search, a filter) is worked out once and then answered from memory (0.05 ms instead of 40–100 ms at 25,000 products). Order of the words in the address and unused words do not matter. The kept answers use the same rules as the catalog: a new data version drops them.
- **Sorted once.** Each sort order (recommended, newest, price, name) is sorted once per catalog, not for every request; a request only filters the sorted list. With nothing picked, filtering and counting are skipped.
- **The cache keeps what is busy.** It now drops the least recently used entry (before, the oldest, which could be the catalog itself once many search answers were kept) and holds 600 entries.
- **Less memory per product.** The catalog keeps the first 140 letters of a description instead of the whole text.
- New test `test:catalog`: 300 random searches give exactly the same products, order and totals as the plain filter-and-sort way, plus checks on keeping and dropping answers and on the cache keeping a busy entry. `test:cache` checks which writes move the data version.
- Limits (measured, 25,000 products with 75,000 variants): the catalog takes about 40 MB of memory. This design (the whole catalog in memory, searched in code) is comfortable up to roughly 20,000–30,000 products; beyond that, searching in the database is the next step.

## 1.6.7

- **Signed out after 30 minutes without activity.**
  - Console: the page signs you out after 30 minutes without a mouse move, key press, scroll or touch (the page refreshing itself in the background does not count). Online, the sign-in cookie also ends 30 minutes after the last request, and every request starts the 30 minutes again, so closing the tab is covered too. Locally, the Console forgets its key and asks you to open the link from the terminal again.
  - Store admin and other staff (cashier, branch, warehouse): the page signs them out after 30 minutes without activity, and the sign-in token itself now lasts 30 minutes from its last use (the server renews it while they work, and refuses it after 30 unused minutes). A sign-in still ends after 7 days at most. Older 7-day staff tokens stop working, so staff sign in once more after this update. Shoppers keep their 7 days.
  - The sign-in page says why you were signed out.
- **Approvals screen redone.** Tabs say what needs doing (Needs you, Waiting for others, In progress, History). Each request is one row with the store, who asked, how long ago, what will change, how many admins approved, a "Hard to undo" mark for stops and rollbacks, and its own Approve and Reject buttons. Click a row for the full details, who approved and who is still to decide. Reject offers quick reasons. "Approve all" for several at once (with a confirmation list). Keys: J K move, A approve, R reject, Enter details. After a decision the next waiting request is selected. The list refreshes by itself without jumping, and not while you are reading a request. Search. Sales partners get Waiting, In progress and History.

## 1.6.6

- **The Console emails the handover notice itself.** On a pending handover, "Email the notice to …" sends the notice and the contract to the sales partner who gives the store up, using the same Resend email settings as invoices (Setup → Billing and emails). Replies go to your billing email address.
- **Once every 6 hours.** After the email is sent the button is switched off, and the handover says when it was sent and when it can be sent again (6 hours later). The Console refuses a second send before then, so a double click or a second admin cannot email the person again. A send that fails does not start the 6 hours.
- Without email settings the button becomes "Open an email to …", which opens your own email program as before.

## 1.6.5

- **A sales partner sees only their own stores.** Before, they saw every store except the owner's. Now the store list, a store's page, billing, invoices, tasks and contracts show only the stores they brought in or that were handed over to them. Admins still see every store except the owner's.
- **Handing a store over to another sales partner.** On a store's contract an admin chooses "Hand over to another sales partner" and picks who takes it. The store changes hands only when all of these have agreed (typed-name signature, like the contract): every admin, the new sales partner and the sales partner who gives it up. The contract text does not change, and a contract everyone has signed stays fixed. The new sales partner can read and sign the handover, but cannot see the store until it is theirs.
- **A sales partner who has left.** If the one who gives the store up is no longer in the system, they cannot sign. The admin emails them the notice ("Email the notice" opens your email program with the text filled in, or copy it), and when they reply that they agree, the admin attaches that email (pasted, or loaded from an .eml or .txt file) as proof. The handover then needs only the admins and the new partner. The Console keeps the email text, who attached it and when, and a fingerprint of it. It cannot check that the email is genuine, so keep the original.
- Changing a store's sales partner by replacing its contract is no longer possible when it already has one: it has to go through a handover.
- The Console does not send email itself: "Email the notice" opens your own email program.

## 1.6.4

- **Each store can have its own contract.** An admin opens a store's contract and chooses "Edit for this store" (or "Write a custom contract" when there is none yet), edits the title and wording in a side panel, and saves. The store's name and the partner are filled in. Other stores keep the standard wording.
  - A custom contract shows a "Custom" pill in the list and a note in the contract panel.
  - Signers are the same as for the standard contract: every admin and the sales partner who brought the store.
  - Replacing an unsigned contract resets its signatures; the earlier version is kept in the history. A contract everyone has signed is locked and cannot be changed.
  - Rules: title at least 3 characters, wording at least 20 letters. Sales partners cannot create or change contracts. Owner stores need no contract.
- Tested through the API (6 new checks in `test-roles`). There is no browser test for the editing flow. The online Console needs `npm run cloud:console-sync`.

## 1.6.3

- **Postgres (Neon) stores: clear messages about the database, and where to restore it.** The Console does not back up or roll back a Postgres database (Cloudflare D1 stores keep their one-click "Also restore the database"). Instead:
  - **On Update:** the confirmation for a Postgres store says the Console does not back up or roll back its database, and to make a backup in Neon (or your own Postgres) first. The update log repeats it with the Neon project, branch and database and the exact time the update started.
  - **On Roll back:** the shop goes back as before. The panel says the database is not rolled back and tells you what to restore in Neon: the project, the branch (the one the Console noted at update time), the store's database name, and the time just before the update (in your time and in UTC). It warns that Neon restores a whole branch, and the branch holds every store's database in the project, so restoring it rolls all of them back; to bring back one store, restore into a new branch and copy that store's database over.
  - Stores that use your own Postgres get the same messages without the Neon details.
- Not run against live Neon: the Neon branch lookup (a read-only call) is the only Neon call this adds, and a failure there is ignored (the project, database and time are still noted).

## 1.6.2

- **The till lists only what the branch holds.** A cashier now sees a product only if at least one of its sizes or colours is in stock at their branch; the category list is trimmed the same way. Inside a listed product, a size with none here still shows as "Out of stock here". Scanning a barcode still finds an item the branch has none of and says there are none here, so a cashier is not told the code is unknown. Stock is set under Branches; products with no stock at a branch no longer appear at that branch's till.

## 1.6.1

- **A friendly page when a store reaches its daily visit limit.** Shoppers who hit the "requests per day" cap now see "We're very busy today ... please come back tomorrow" (with a Check again button and the shop's WhatsApp link) instead of half-broken pages. The page opens itself again when the new day starts (midnight Pakistan time). It never mentions plans or limits. Staff screens, sign-in and payment callbacks are not counted and never see it. Covered by a new browser step in the `requests` e2e section.

## 1.6.0

- **The owner's work is invisible to everyone else in the Console.** Stores the owner sets up, their activity, audit entries, invoices, jobs and approvals are hidden from admins and sales partners; where a name would show, it reads "An admin". Admins and sales partners are not told what the owner can do, and the owner's name is removed from approvals, votes and contracts.
- **Agreements.** A store the owner brings in needs no contract. A store an admin or a sales partner brings in does. Every admin signs it, plus the sales partner when one brought the store.
- **Approvals.** Everything a sales partner asks for waits until every admin approves it (the owner only if there are no admins).
- **People.** The owner sees everyone who can sign in, can add admins and sales partners, and can revoke anyone's access (except themselves). Admins can still add and remove sales partners only.
- **Access screen** (replaces "Sales access"): the owner sets what each kind of user may do, with a tab for Admins and one for Sales partners. An admin sees only the Sales partners tab, so admins can set permissions for lower-level users only. The default is everything allowed (what sales partners could do before). A choice applies to everyone of that kind, not person by person; a switched-off action is refused at once.
- Heads-up: stores already created by the owner's own sign-in become hidden from admins and sales partners. Redeploy the online Console with `npm run cloud:console-sync` (the team service changed so the owner can add and remove admins online).
- The online Console no longer fails every page when the team list is briefly unreachable; it keeps using the last known owner.

## 1.5.1

- **Deploying the online Console no longer gives up on Cloudflare registry timeouts.** `npm run cloud:console-sync` now retries the image upload (default 6 tries, `--retries=N`) when it fails with "timeout awaiting response headers", a reset, EOF or a 5xx, waiting a little longer each time; layers already uploaded are kept, so each try sends less. Wrong logins and config errors still stop at once. The image itself is smaller: npm's download cache is cleaned inside the build step, build caches and temp files are removed, and `site/`, docs, `*.md`, `tests/e2e` and zips are left out of it. Docker is also told not to attach provenance data to the push.

## 1.5.0

- **Forgot password, for the store admin and for shoppers.** "Forgot your password?" sits under the password box on both log in pages. The person enters their email and gets a link (one use, valid one hour); the page it opens asks for the new password twice. Staff links open the admin page (`/admin/reset-password`), shoppers' open the store page (`/reset-password`). The form answers the same whether or not the email has an account, at most 3 links an hour are sent per account, and using a link retires all the others. The email is a new template, "Password reset", editable under Admin → Email, and is sent even if the store switched its other emails off. It needs email to be set up (Resend); without it no link can be sent. Run the new migration `0010_password_resets` (`npm run db:migrate:remote` / `db:migrate:pg`) before this release. Signing in elsewhere is not cut off by a reset: existing sessions end when they expire.
- **Quick filters on Products**, like Customers: All, Visible, Hidden, Out of stock, Low stock (1 to 3), On sale and Recommended. They work with search and with "load more", and the count follows the filter.
- **Add sizes or colours** button (and Alt+V) on the plain-product form.

## 1.4.1

- **Cart: Checkout always in view.** The panel's footer is now just the total and the Checkout button, pinned to the bottom. The price breakdown (subtotal, each promotion, delivery, tax) scrolls with the items, so many promotions can no longer push Checkout off screen.
- **Products without variants.** In the product form, "This product has options" is off for new products: enter only stock, SKU and barcode. It is stored as one hidden "Standard" variant, so cart, orders and stock work as before; saving again keeps the same variant. Switch the option on for sizes, colours and the rest. The API accepts a product with no `variants` too (optional `stock`, `sku`, `barcode`).

## 1.4.0

- **Console on phones**: a top bar with a menu button and search, the sidebar as a slide-in drawer (closes on a tap, Esc or the dark area), tables shown as cards with each value labelled, full-screen side panels and dialogs, bigger tap targets and no iPhone zoom on fields. Checked at 360, 390 and 768 px.

(Everything below was released under 1.3.0 by mistake, so stores already on 1.3.0 did not show "needs update". The version is raised to 1.4.0 so they do.)

- **The cart is a side panel, not a page.** On wide screens it is open beside the page by default and stays there while the shopper browses, on every page including checkout, and after a reload, until they close it with the X; the cart icon opens it again. All items, the coupon box, totals and Checkout are in the panel, so the separate cart page is gone (old `/cart` links open the panel on the home page). On phones it opens from the cart icon as a bottom sheet.
- **Side panels can be resized** everywhere: store, admin (all forms that open as a side panel), the cart and the Console. Drag the panel's inner edge, or focus it and use the left and right arrow keys (Shift for bigger steps); double-click resets. The width is remembered per kind of panel.

- Staff sign-in on a shared machine: after a warehouse, branch, pharmacist or cashier logs out, the next person who signs in goes to their own screen. Before, the login page kept the previous person's screen in its address and the new person was refused there and sent back to login. A saved address is now followed only if that person may open it; someone signed in as another role is sent to their own home instead of the login page. `npm run test:routing`.
- Cart: stock is checked again every time the cart is shown. Items that are sold out, gone or not on sale yet are marked, "Only N left" offers a one-tap fix, and Checkout waits until they are sorted (the server still refuses them at checkout).
- Product page, desktop: the Add to cart button no longer paints over the sticky header while scrolling.

- Console → Activity → **Audit trail** (owners and admins): every change anyone makes in the Console, and every refused try, with who, role, what, store, result and the address it came from. Passwords and keys are never recorded. Kept in the Console database (kind `audit`, newest 3,000). `npm run test:audit`.

- **Website for estoreops.app** (`site/`): a one-page site with a "Sign in to the Console" button and partner links. `npm run site:deploy` publishes it to Cloudflare; `site:build` and `site:dev` build and preview it.

- Store admin → Products → **Update prices**: change many prices at once by typing in a list, by increasing or decreasing everything shown (percentage or rupees, with rounding), or through an Excel file (download, edit, upload). Every way shows a Now → New check first, warns about doubtful prices, and the save appears in Admin → Activity.

- Contracts: a contract signed by every party can no longer be changed or replaced by anyone. Sales partners cannot edit contracts. Each contract shows whether it is in force (store exists, switched on, no unpaid invoice), not in force, or ended (store deleted).

- Console → **Activity**: who ran which task (update, roll back, new store…), when, the result and the log. The store's own Activity page shows the person's email for updates and roll backs.
- The agreement and the store contract are edited in a formatted-text editor (headings, bold, lists, tables, alignment, fill-in fields for store, company, sales partner and date).
- A store update that finds a newer database than the Console says so and tells you to update the Console; failures show wrangler's real error.

- Online Console: new and reset admins/sales partners must choose their own password at first sign-in; "Change password" for everyone but the owner (migration 0003).
- Console roles: **owner**, **admin** and **sales partner**. Sales partners can look at stores; every change they ask for waits until every admin approves it (the owner is not asked), then it runs as the manager. One rejection stops it. Secrets, billing, Setup, the team, deleting a store and the agreement are closed to sales partners.
- Sales partners must read and accept a legal agreement (typed name = electronic signature) before first use; declining signs them out. Every answer is kept with the exact text, version, time and address. New screens: **Approvals** (My requests for sales partners), **Team**, **Agreements** (edit the text, open and print signatures).
- Sales partners see Billing only for stores they set up (read-only). Owners and admins see **Cloudflare costs so far** in Billing, from when the Console was created.
- Store contracts (Console → Contracts): every store gets a contract signed (typed name) by every owner and admin and by the sales partner who brought the store. The wording is a placeholder until you decide it; edit it in Contracts. Replacing a contract keeps the old signatures in its history.
- Add a store → Limits step shows an **estimated monthly Cloudflare cost** for the store, from its limits and your guesses of visitors, orders and photos.
- The Console now runs one task per store at a time, so two stores can be updated together. Tasks for everything (update all, save settings for all) still run alone.
- Console database migration `0002_roles`; redeploy the gate with `npm run cloud:console-sync`. `npm run cloud:admins -- add --role=sales partner`.

## 1.2.0
- Stock requests: the warehouse sees what is available when approving, and gives a reason when it sends less. Fixed stock showing 100 after a supplier order (migrations 0005, 0006).
- Warehouse and branch screens use the same design as the admin.
- Couriers on or off per store (manual carrier list, tracking id and status when off). Online payments through JazzCash, with a receipt fallback (migration 0007).
- Console "Add a store" is now a wizard of modules and limits: sales tax, branches, warehouses, till, FBR, prescriptions, couriers, payments; limits for products, categories, promotions and shopper requests per day (migration 0008).
- Activity: who changed what, shown under Admin → Activity (migration 0009).

- Dark mode: a sun/moon button in the shop header and menu, the admin sidebar (and phone "More" sheet), the till, the pharmacist desk and the Console sidebar. The choice is remembered per browser; with no choice the device decides. The shop's dark colours are worked out from the store's own colours.
