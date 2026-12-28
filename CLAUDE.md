# Toy Nation – Wholesale Catalogue & Order Portal

Brand website + order management for Toy Nation (toys & seasonal wholesale, Nashik). Live: https://toynation.vercel.app
Address (footer/About): Rajneel Square, Near Indian Oil Pump, Mumbai-Agra Service Road, Ojhar (MIG), Nashik, Maharashtra 422207.

## Working rules
- Build only what is asked. No extra features, no refactors, no placeholders.
- NO tests, no test frameworks, no test files. After each change run `npm run build` (and `npx eslint .`); fix errors; commit.
- Keep explanations short.

## Stack
- Next.js 16 (App Router, TS, Server Components + Server Actions/Route Handlers). Route guard file is `proxy.ts` (not middleware). `cacheComponents` is OFF; pages showing stock/price use `export const dynamic = "force-dynamic"`. Read `node_modules/next/dist/docs/` before using unfamiliar APIs.
- Tailwind CSS v4 (theme tokens in app/globals.css; `@apply` of custom classes is not allowed).
- Neon Postgres + Drizzle ORM via the **Pool/websocket driver** (`drizzle-orm/neon-serverless`, lib/db/index.ts) — transactions + `SELECT … FOR UPDATE` rely on it. drizzle-kit for migrations.
- Auth: custom. bcryptjs PIN hashes, `jose` JWT in httpOnly cookie `tn_session` (90 days). Lockout 15 min after 5 wrong PINs.
- Images: Cloudinary Upload Widget (signed via /api/admin/cloudinary-sign, folders `toynation/products` and `toy-nation/banners` only); URLs from `cldUrl()` in lib/images.ts (`f_auto,q_auto,w_400` cards, `w_1200` detail) and `bannerImageUrl()` in lib/banner-presets.ts (fit: whole photo layered over a blurred `c_fill` copy, `pg_1` so GIFs are still; crop: `c_crop,x,y,w,h/c_fill,ar_12:7,w_800,f_auto,q_auto`, or `c_fill,g_auto,ar_12:7,f_auto,q_auto,w_800` without coordinates; `b_blurred` does not work: video only). No Vercel image optimisation.
- Icons: lucide-react (no emoji in the UI).
- Excel import: SheetJS (`xlsx` 0.20.3 from cdn.sheetjs.com) parsed in the browser, rows POSTed as JSON.
- Analytics: @vercel/analytics (components/WebAnalytics.tsx in the root layout); `beforeSend` drops /admin and /staff page views.
- Hosting: Vercel project `toynation`; GitHub `toynation9595/Toynationorder` (branch main). One Neon DB (dev and prod share it).

## Env vars
DATABASE_URL, SESSION_SECRET, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
NEXT_PUBLIC_OWNER_WHATSAPP (10 digits; order WhatsApp + WhatsApp button), NEXT_PUBLIC_CONTACT_PHONE (Call button),
NEXT_PUBLIC_BUSINESS_HOURS (text; hidden when empty), OWNER_MOBILE / OWNER_PIN (seed script only),
CRON_SECRET (Vercel only; Vercel sends it to /api/cron/*, which answers 401 without it).
Local: `.env.local` (git-ignored). Vercel: production env vars (NEXT_PUBLIC_* are build-time — redeploy after changing).

## Operations
- Windows/PowerShell: use `npm.cmd` / `npx.cmd`. OneDrive can lock `.next` (EPERM on build) → delete `.next` and rebuild; stop the dev server before building.
- Migrations: `npx drizzle-kit generate --name <x>`, then `npx drizzle-kit migrate` (runs against the live DB). Column renames make `generate` prompt interactively → write a `--custom` migration by hand and replace its `meta/NNNN_snapshot.json` with a fresh snapshot of the current schema (keep `id`/`prevId`); a follow-up `generate` must say "No schema changes".
- Order matters: run additive migrations before deploying code that reads the new columns; for renames, migrate and deploy back to back.
- Deploy: `npx vercel deploy --prod --yes` (CLI sometimes returns "Not authorized" — just retry). Then `git push`.
- SQL pitfalls: (1) Drizzle drops table prefixes from columns inside selected `sql\`\`` fields of single-table queries → write correlated subqueries as raw SQL with explicit aliases (see lib/stock.ts). (2) In Postgres regex use `[[:space:]]`, not `\s` (escaping breaks across JS→SQL).
- Before risky data/SQL changes, dry-run inside `BEGIN … ROLLBACK` with a temporary `scripts/_check*.ts` (`npx tsx --conditions=react-server …`), then delete the script. Never insert test orders without explicit order_no (sequence gaps).

## Roles & pricing (CRITICAL)
- guest: no account, RETAIL price. owner sees retail on the public site.
- retailer: created by owner only; mobile + PIN; sees WHOLESALE price. Login → / (home), or the page that asked for the login.
- owner: full admin (/admin/*), may also open /staff/*. Login → /admin/orders. No cart.
- employee: created by owner (Admin → Employees); may use ONLY /staff/* (proxy.ts redirects everything else); login → /staff/orders; never receives customer mobile numbers (not selected server-side). No cart.
- ERP Sales Price = WHOLESALE rate (`products.wholesale_price`). Retail = wholesale × 2 (`RETAIL_MULTIPLIER`, `priceFor()` in lib/pricing.ts). No rounding (rates/amounts numeric(12,3)); display ₹ with paise, Indian formatting.
- Price is decided on the server from the session. Browser product data has ONE `price` field to show, plus `shareRate` (always retail, only for share captions); never send wholesale to a guest. Admin products shows Wholesale and Retail (×2).
- Packing charge: wholesale orders only, 1% of items subtotal (`PACKING_CHARGE_RATE`, `packingChargeFor()`), stored in orders.packing_charge; orders.total = items + packing charge. Shown as "Packing charges (1%)" in cart, checkout, order-placed, WhatsApp, my-orders, admin, staff.
- Checkout ignores client prices and recalculates every line. Existing orders keep their snapshot rates. No GST, no MOQ, qty = positive integer.
- Mobiles: India only; users type 10 digits (`^[6-9]\d{9}$`), stored as 10 digits, "+91" fixed prefix in inputs, WhatsApp links use `91` + number.

## Database (lib/db/schema.ts)
- users: id, mobile (unique), name, shop_name, city, pin_hash, role ('owner'|'retailer'|'employee'), is_active, failed_attempts, locked_until, last_seen_at (retailers only), created_at
- categories: id, name, slug (unique), sort_order, is_active, created_at
- products: id, barcode (unique, THE PRODUCT KEY), code (ERP code, not unique), erp_name, display_name (null), description (null), unit, wholesale_price (numeric 10,2), stock_qty, in_stock, category_id (null), is_visible, last_received, updated_at
- product_images: id, barcode (fk), public_id, format (null; 'gif' → still frame in lists), is_primary, sort_order, created_at
- orders: id, order_no (sequence from 1001, shown `TN-1001`), user_id (null = guest), customer_name, shop_name (null), mobile, city, price_type ('retail'|'wholesale'), packing_charge, status, total, notes, packed_by, packing_started_at, packed_at, dispatched_at, confirmed_at (legacy, unused), created_at, updated_at
- order_items: id, order_id, product_code, barcode (null only for pre-barcode orders), product_name (shown name snapshot), unit, qty, rate, amount, packed (bool), packed_qty (null)
- cart_items: (user_id, barcode) PK, qty, updated_at — retailers' saved carts
- settings: key/value — `last_import_at`
- banners: id, image_public_id, fit_mode ('fit'|'crop', default fit), crop_x / crop_y / crop_w / crop_h (int null; original-image pixels), label (null), title (≤ 40), link_text, link_type ('category'|'product'|'search'), link_value (slug / barcode / search text), color ('orange'|'pink'|'teal'|'purple'|'amber'), starts_at / ends_at (date null), is_active, sort_order, created_at, updated_at
- activity_events: id, user_id (null only for login_failed with an unknown mobile), type ('login'|'login_failed'|'visit'|'search'|'product_view'|'cart_add'|'order_placed'), data (jsonb), device, created_at
- Seed (`npm run db:seed`): owner from OWNER_MOBILE/OWNER_PIN. Migrations 0000–0014 in /drizzle.

## ERP stock import (/admin/import, app/api/admin/import, lib/erp-import.ts)
- .xlsx, first sheet; skip first 4 rows; columns by position (0-based): 0 Code, 1 Product Name, 2 Unit, 3 Current Stock, 12 Sales Price, 15 Rec.Date (`06-Sep-26`), 23 Barcode. Never store any other column.
- Skip rows with empty Barcode/Code or Sales Price ≤ 0. Group by Barcode: stock_qty = SUM(stock); code/erp_name/unit/wholesale_price/last_received from the latest Rec.Date row (tie → last).
- Upsert by barcode updating ONLY code, erp_name, unit, wholesale_price, stock_qty, in_stock (= stock_qty > 0), last_received. Never touch category, visibility, images, display_name, description. New barcodes inherit the category of an existing product with the same code.
- Barcodes in DB but not in the file → stock_qty = 0 AND in_stock = false (an old qty must never count as available).
- Summary: new / updated / "Set to zero (not in file): n" (barcodes on expand) / skipped. Sets settings.last_import_at; revalidates the site.

## Stock (lib/stock.ts) — reserved at order PLACEMENT, computed, nothing stored
- reserved = Σ qty over orders 'new' | 'packing' | 'packed', plus 'dispatched' with dispatched_at > last_import_at; 'packed'/'dispatched' count COALESCE(packed_qty, qty). Cancelled never counts (cancel = released).
- available = 0 if in_stock is false, else max(0, floor(stock_qty − reserved)).
- Public site shows only is_visible products with available > 0 in active (or no) categories. Admin products lists all with Stock / Reserved / Available.
- Checkout (app/(site)/checkout/actions.ts): ONE transaction — lock product rows FOR UPDATE (barcode order), recompute available, reject per item "Only X available", else insert order + items. Staff/owner accounts can't order.
- revalidatePath('/', 'layout') after order placement, every status change and every import.

## Product names (lib/productName.ts)
- cleanName(erp_name): "T" + 3-letter word → drop both; "BAH DBT" → drop both; else a single-letter first word → drop it; never empty. Shown name = display_name ?? cleanName(erp_name), everywhere incl. order snapshots and WhatsApp. `shownNameSql` (lib/catalog.ts) mirrors it for sorting.
- Search (display_name, erp_name, code, barcode) is search-as-you-type (components/LiveSearch.tsx, 300 ms) on /products and Admin → Products; home search submits to /products?q=.

## Catalogue (lib/catalog.ts)
- ONE query builder `queryPublicProducts()` for home, /products, search, product page, cart and checkout; returns `available` as a number and one `price`.
- Pagination: components/Pagination.tsx + lib/paging.ts on /products (24 per page), Admin → Orders / Products and the activity timeline. ?page=N keeps the filters (category/search changes reset it); out-of-range → first/last page. Links end in `#list`, so each paginated list needs id="list".
- Product card: image (GIF → first frame), name (2 lines), barcode, unit, "Stock: n", price, QtyStepper (Add / − qty + capped at available; "Max n available"; "Out of stock" at 0).
- Share (components/ShareButton.tsx; cards, product page, story view): device share menu with the photo (`shareImageUrl()`: still JPG) and caption (name, "MRP" = RETAIL rate for everyone, barcode, "Buy now:" link). No share menu → WhatsApp with the caption. Product pages have Open Graph name + photo, no price.
- Product page: gallery (GIFs animate), description, stock, large QtyStepper. Cart page: "You may also like" row (same categories, fallback newest; excludes cart items).

## Cart (lib/cart.ts, components/CartProvider.tsx — one context for header link, mobile bar, steppers, cart, checkout)
- Guest: localStorage `tn_cart_guest` (old key `tn_cart` removed on load). Retailer: cart_items via server actions in app/(site)/cart/actions.ts (user from session only), every write capped at available; first page after login merges the guest cart (add, cap) then clears it. Owner/employee: no cart UI.
- Logout (components/LogoutButton.tsx) clears the in-memory cart and `tn_cart_guest` before signing out. Placing an order deletes the retailer's cart_items / clears the guest cart.
- Cart page clamps stored qtys to current stock on load (notes reductions/removals). Header link and mobile sticky bar (<768px, not on /cart or /checkout) show item count only. Cart/checkout show Items, Packing charges (wholesale), "Estimated total" + "Final bill after packing".

## Orders, statuses & packing
- Flow: new → packing → packed → dispatched, plus cancelled (lib/order-statuses.ts; retailers see 'packing' as "Being packed"). No confirmation step.
- Staff (/staff/orders tabs To pack / Packing / Packed / All; /staff/orders/[id]; actions lock the order row FOR UPDATE): "Start packing" only on 'new' (sets packing, packed_by, packing_started_at; someone else's → "Being packed by {name}", blocked; only packed_by edits). Each tick saves instantly; "Short" sets packed_qty 0..qty. "Finish packing" only when all rows are done → packed_qty = qty for ticked rows, status 'packed', packed_at.
- Owner (admin order detail): only cancel (new/packing/packed) or packed → dispatched (after ERP billing; sets dispatched_at), plus notes. Shows packed by/at, short items in amber, packed total; "Stock released" on cancel. An order stuck in 'packing' can only be cancelled.
- Order-placed page (visible to the placing browser via signed cookie, the owning retailer, or owner): WhatsApp button to NEXT_PUBLIC_OWNER_WHATSAPP with the summary. Shop name optional at checkout (NULL when empty; lines skipped when empty).

## Activity tracking (lib/activity.ts writes, lib/activity-report.ts reads)
- Retailers only; guests, employees and the owner are never tracked, except 'login_failed' (any valid mobile tried: wrong PIN, locked, inactive, unknown). User id always from the server session. NEVER store IP addresses; device = "Android · Chrome" (lib/device.ts).
- Writes run in `after()` inside try/catch: tracking must never block or break the user's action. Read `headers()` before `after()`.
- last_seen_at: updated from getCurrentUser() at most once per 5 min; a gap of 30+ min (or never seen) also records 'visit' (precision is therefore ±5 min).
- 'search' {query, result_count}: page 1 of /products?q= only; typing on within 1 min ("rak" → "rakhi") and the same query within 10 min update the existing event. 'product_view' {barcode}: once per barcode per 10 min. 'cart_add' {barcode, qty}: qty = units added (never decreases); clicks on the same product within 2 min add up. 'order_placed' {order_no, total}.
- Kept 90 days: daily Vercel cron (vercel.json, 20:30 UTC = 02:00 IST) → /api/cron/cleanup-activity.
- Do not add `loading.js` or `prefetch={true}` to product pages: prefetches would then count as views.
- /admin/activity (force-dynamic, Asia/Kolkata, week starts Monday): summary cards; tabs Retailers (sort by last active; "Inactive 14+ days" = no visit or order for 14 days, counted from account creation if neither), Carts not ordered (cart unchanged 24+ h, value at wholesale, WhatsApp reminder), Searches (top 20 + no results, 30 days), Products (most viewed vs most ordered by retailers, 30 days), Logins (latest 100; amber = 3+ failures on one mobile within an hour).
- /admin/activity/[userId]: retailer timeline by day, last 90 days, 50 per page. Linked from Admin → Retailers ("View activity").

## Admin (/admin, owner)
Orders (filter by status, search order no/mobile/shop/name, packed by/at) · Banners (see above) · Products (search, filters uncategorised/no image/out of stock, bulk category, visibility, display name/description editor, Cloudinary images: multiple, primary, delete also from Cloudinary; formats jpg/jpeg/png/webp/gif ≤ 10 MB) · Import · Categories (add/rename/reorder/activate) · Retailers · Employees (add/edit/reset PIN/activate) · Activity (see above) · Packing link → /staff/orders.

## Design
- Playful-but-clean toy brand, white background, mobile-first. Fonts: Fredoka (headings), Inter (body). Palette tokens: brand #5B3FA0 (dark #3D2C6E), tn-orange #F07A2E, tn-pink #E8488A, tn-teal #2BB5BE, tn-yellow #F5C518.
- Logos: `/logo-tn-mark.png` (36px tall) directly on purple in the site header and footer + "Toy Nation" text. `/logo-transparent.png` is currently unused. `/logo.png` (signboard photo) only inside LogoTile on the login card and admin/staff headers — never bare on white.
- App icons / PWA: app/favicon.ico, app/apple-icon.png, app/manifest.ts + public/icon-192.png, icon-512.png, icon-maskable-512.png. Installable; no service worker, no offline mode. `themeColor` is in the `viewport` export of app/layout.tsx.
- Site header: logo + name left; pill search (translucent white, submits to /products?q=) centred on md+ (max 360px), its own full-width row below the bar on mobile; nav right. Retailer header: Products, Cart, "My orders" pill; greeting strip with Logout.
- Home (app/(site)/page.tsx, force-dynamic), in order:
  1. Hero (purple): lg+ two columns — left headline "Toys & seasonal goods, wholesale", subtext with {count}+, "Browse products" (yellow) + "Retailer login" (outline, only when logged out); right BannerSlider. Mobile: text then slider. Staggered slide-up entrance + floating confetti dots (`.tn-rise` / `.tn-float` in globals.css, off for prefers-reduced-motion).
  2. Selling points band (white, bottom border; 4 in a row / 2×2 mobile): Home delivery, Wholesale rates, Live stock, {count}+ products. These appear only here.
  3. Browse as stories (white; "All" + one round bubble per active category, see Story view) → 4. Shop by category (tinted; tiles → grid) → 5. New arrivals (white) → 6. Visit our store (tinted; address, hours, Call / WhatsApp / Directions; `-mb-16` so the tint meets the footer) → footer.
  - {count} = `countPublicProducts()` (same filter as the public list), `productCountLabel()` rounds down to the hundred ("1,200+"; exact below 100).

## Story view (/stories/[categorySlug], components/StoryViewer.tsx, StoryBubbles.tsx)
- Home bubbles: "All" first (/stories/all = every listed product; newest arrival's photo; slug `all` is reserved), then every active category from `getActiveCategories()` (the same list and order as the products page filter; do not filter it). Photo = first visible product with one (in stock first), else the initial letter. No available products → grey ring, opens the category grid. Mobile: snap scroll + right fade; md+: arrow buttons when the row overflows.
- Full-screen product browser for one active category; opened from the home bubbles and "View as story" on /products?category=. Unknown/inactive category → 404; no listed products → the category grid.
- `storyProducts()` (lib/catalog.ts, same query builder: role price, available > 0), newest first (last_received). Photo = primary image at w_1080 (GIFs animate); next 2 are preloaded.
- Fixed overlay inside the (site) layout, so it shares the one CartProvider and QtyStepper. Max 480px on a dark backdrop. Progress bars: one per product, in blocks of 30.
- Photo area only: tap right/left 40% = next/previous (waits 220 ms for a double tap), swipe, swipe down = close, pinch / double-tap zoom. Buttons, ← → and Esc too. After the last product it closes. No auto-advance.
- Close = router.back() when the previous history entry is ours, else /products?category={slug}. Story views are not recorded as 'product_view'.

## Banners (lib/banner-presets.ts, lib/banners.ts, app/admin/banners, components/BannerCard.tsx + BannerSlider.tsx)
- Public slider shows banners with is_active and today (Asia/Kolkata, `todayIST()`) within starts_at..ends_at (nulls open), by sort_order. Card: 12:7 photo, label in preset colour, title, link text + arrow; whole card links to `bannerHref()` (category → /products?category=slug, product → /products/{barcode}, search → /products?q=).
- 2+: auto-rotate 3.5 s, slide transition, dots, swipe, pause on hover; all slides rendered in one row (equal height), each exactly the container width. The hero grid needs `grid-cols-1` (minmax(0,1fr)): an auto column grows to the slides' width and cuts the card off on phones. 1: static. 0: default "Browse {count}+ products" card → /products.
- Admin → Banners: list (thumbnail, title, status Live / Scheduled / Off / Expired via `bannerStatus()`, dates, ▲▼ reorder, active switch, edit, delete). /admin/banners/new and /admin/banners/[id]: upload (required; any shape, no crop step), Fit / Crop toggle (switching keeps the crop coordinates), "Adjust crop" (Crop mode only; react-easy-crop on the original image, 12:7, no re-upload; saved with the form), label, title, link text, link type + value (category dropdown / barcode with lookup and "Use product photo" / search text), colour presets, Show from / until, active; live preview. "Use product photo" stores the product's primary image public_id (no re-upload). `dropPhoto()` in actions.ts is the only place banner photos are deleted (replace, delete, discarded uploads): only from `toy-nation/banners/` and only when no banner uses it, never a product photo. Deleting a product image that a banner shows removes it from the product but keeps the Cloudinary file.
- Every banner write revalidates / and /admin/banners.

## Pages
Public: `/` · `/products` · `/products/[barcode]` · `/stories/[categorySlug]` · `/cart` · `/checkout` · `/order-placed/[orderNo]` · `/login`
Retailer: `/my-orders` · `/my-orders/[orderNo]`
Owner: `/admin/{orders,orders/[id],products,import,categories,banners,banners/new,banners/[id],retailers,employees,activity,activity/[userId]}`
Staff (employee or owner): `/staff/orders` · `/staff/orders/[id]`

@AGENTS.md
