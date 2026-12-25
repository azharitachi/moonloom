export const store = [
  {
    slug: 'appearance',
    title: 'Appearance: make the store yours',
    category: 'store',
    minutes: 5,
    context: ['/admin/appearance'],
    summary:
      'Templates, brand, colours, header, home page, shop cards and footer, with a live preview.',
    keywords: [
      'theme',
      'logo',
      'colour',
      'font',
      'brand',
      'template',
      'header',
      'footer',
      'layout',
      'design',
      'look',
      'preview',
      'publish',
      'store name',
    ],
    related: ['home-page', 'filters', 'delivery-fees'],
    body: [
      {
        p: '[Appearance](/admin/appearance) controls how the shop looks to shoppers. The **live preview** on the right shows phone or desktop, home or shop page, and updates as you type. Nothing goes live until you press **Save & publish**.',
      },
      {
        table: {
          head: ['Tab', 'What you control'],
          rows: [
            [
              'Template',
              'Start from a ready-made look (fashion, electronics, beauty, jewellery, home, kids, outdoor, grocery, minimal). Replaces the settings below, then tweak.',
            ],
            [
              'Brand & wording',
              'Store name, tagline, logo or symbol, and the words used in the shop (for example "Size" can become "Storage").',
            ],
            ['Colours & fonts', 'Main and accent colours, font style, corner roundness.'],
            ['Header & menu', 'Menu links, announcement bar, search and header style.'],
            [
              'Home page',
              'The hero banner, category shortcuts and the rows of products. See [Home page rows](/admin/help/home-page).',
            ],
            [
              'Shop & cards',
              'Product card style, list or grid default, and how the filter panel looks.',
            ],
            ['Footer', 'About text, opening hours, address, contact details.'],
          ],
        },
      },
      {
        tip: 'Changed your mind? **Reset to defaults** goes back to the template you started from. Unsaved changes are never published.',
      },
      {
        note: 'The admin panel itself is not affected by any of this; it always keeps its own look.',
      },
    ],
  },
  {
    slug: 'home-page',
    title: 'Home page rows',
    category: 'store',
    minutes: 3,
    context: [],
    summary:
      'Arrange what the home page shows, top to bottom: category shortcuts, product rails and perks.',
    keywords: [
      'home',
      'homepage',
      'rows',
      'rail',
      'new arrivals',
      'sale',
      'recommended',
      'hero',
      'banner',
      'perks',
      'slides',
    ],
    related: ['appearance', 'promotions'],
    body: [
      {
        p: 'Appearance → **Home page** lists the rows in the order shoppers see them. Each row has a type:',
      },
      {
        list: [
          '**Categories**: round shortcuts to your categories.',
          '**Rail**: a row of products. Its **source** can be *newest*, *sale* (products with an active offer), *recommended* (products marked Recommended), *top rated* (the best reviewed products) or a single category.',
          '**Perks**: small reassurance boxes such as "Cash on delivery" or "Warranty included".',
        ],
      },
      {
        p: 'Use the up and down arrows to reorder, and the switch to hide a row. The **hero** (the big banner at the top) can be a single picture, a split layout or a slideshow with its own buttons. Each slide can also have a **background video**: a short silent clip (upload up to 25 MB, or paste a YouTube or Vimeo link) that loops behind the words. The picture you choose shows while it loads, and for shoppers who turned animations off on their device.',
      },
      { tip: 'A "sale" rail is empty when no promotion is running; the row simply does not show.' },
    ],
  },
  {
    slug: 'emails',
    title: 'Customer emails',
    category: 'store',
    minutes: 4,
    context: ['/admin/email'],
    summary: 'Which emails are sent, how to edit them, and how to set up sending.',
    keywords: [
      'email',
      'resend',
      'notification',
      'order confirmation',
      'status email',
      'template',
      'subject',
      'sender',
      'from address',
      'domain',
    ],
    related: ['orders', 'customers'],
    body: [
      {
        p: 'The shop can email customers when an order is placed and when its status changes. Open [Email](/admin/email) to switch each message on or off and change the wording, then press **Save emails**.',
      },
      { h: 'Setting up sending' },
      {
        steps: [
          'Create an account at resend.com and verify your sending domain.',
          'Create an API key (it starts with `re_`).',
          'Give the key to whoever deploys the store; it is stored as a secret named `RESEND_API_KEY`.',
          'Set the **From** address in the Email page to an address on your verified domain.',
        ],
      },
      {
        warn: 'Without a verified domain and a key, no emails are sent. Orders still work normally.',
      },
      {
        note: 'Pending orders send no status email. Confirmed, shipped, delivered and cancelled do (when switched on).',
      },
    ],
  },
  {
    slug: 'import-excel',
    title: 'Import products from Excel',
    category: 'store',
    minutes: 6,
    context: ['/admin/import'],
    summary:
      'Load or update a whole catalogue from one workbook: download a template, fill it in, check it, import it.',
    keywords: [
      'import',
      'excel',
      'xlsx',
      'bulk',
      'upload',
      'spreadsheet',
      'template',
      'sample',
      'csv',
      'many products',
      'replace catalogue',
    ],
    related: ['import-columns', 'import-errors', 'purchase-price-profit'],
    body: [
      {
        p: 'Use import when you have more than a handful of products. The workbook can also set up categories, filters and the store look, so a new shop can be created from one file.',
      },
      {
        steps: [
          'Open [Import](/admin/import) ([[Alt+I]]) and download the **Sample store** (24 products to experiment with) or the **Blank template** (headings only).',
          'Fill in the sheets. Fields marked with * in the Help sheet are required. [Every column is explained here](/admin/help/import-columns).',
          'Drop the file on the page. It is read in your browser; the page lists the sheets it found with row counts.',
          'Choose **Add & update** (new items are added, existing ones with the same name are updated, nothing is removed) or **Replace catalogue** (removes the current products and categories first; orders are kept).',
          'Press **Check file**. Nothing is saved; problems are listed by sheet and row.',
          'When the check is clean, **Import now** unlocks.',
        ],
      },
      { h: 'Safe to repeat' },
      {
        p: 'Re-importing the same file updates products by name; it never creates duplicates. A blank **cost_price** cell keeps the purchase price you already saved.',
      },
      {
        warn: '**Replace catalogue** removes every current product and category. Use it only to start over, and check the file first.',
      },
      { h: 'Limits' },
      {
        p: 'Up to 5,000 rows per sheet and 5 MB per file. Images are web addresses (separate several with commas). Use the same field limits as the forms: for example a price above 10,000,000 is reported as an error.',
      },
      { try: { label: 'Open the import page', to: '/admin/import' } },
    ],
  },
  {
    slug: 'import-columns',
    title: 'Import reference: every sheet and column',
    category: 'store',
    minutes: 4,
    level: 'Intermediate',
    context: [],
    summary: 'The complete list of sheets and columns the Excel import understands.',
    keywords: [
      'columns',
      'sheet',
      'reference',
      'cost_price',
      'compare_at_price',
      'slug',
      'featured',
      'active',
      'filter:',
      'variants sheet',
      'store sheet',
    ],
    related: ['import-excel', 'import-errors'],
    body: [
      {
        p: 'Column names are not case sensitive. Yes/no columns accept yes, no, true, false, 1 or 0. `*` means required.',
      },
      { h: 'Branches, people, promotions and coupons' },
      {
        p: 'These sheets need the matching extra (Branches, Till, Prescriptions). If an extra is off, the sheet is skipped and the check tells you. They follow the same rules as the admin screens and nothing is saved until the whole file is clean.',
      },
      {
        table: {
          head: ['Sheet', 'Columns'],
          rows: [
            [
              'Branches',
              'name *, address *, lat *, lng *, city, phone, email, hours, delivers, pickup, radius_km, delivery_fee, active. Matched by name.',
            ],
            [
              'Cashiers',
              'name *, email *, password (needed for a new login), branch *, phone, max_discount_pct, can_refund. Matched by email.',
            ],
            ['BranchStaff', 'name *, email *, password, branch *, phone.'],
            ['Pharmacists', 'name *, email *, password, phone, license_no.'],
            [
              'Promotions',
              'name *, kind * (product, variant, bundle, order), type * (percent, amount, fixed for bundles), value *, items, code, min_order, usage_limit, starts_at, ends_at, badge, description, active. In items write `Product`, or `Product | Size | Colour`, separate several with `;` and add `x2` for a quantity.',
            ],
            [
              'Coupons',
              'code *, type *, value *, name, min_order, usage_limit, starts_at, ends_at, active, description. Matched by code.',
            ],
            [
              'stock:<Branch name>',
              "A column on Products and Variants for each branch, holding that branch's stock. Stores with branches use these instead of the plain stock column.",
            ],
          ],
        },
      },
      {
        tip: 'A blank password keeps the existing one. Passwords in a workbook are plain text, so keep such files private and change them on a live store.',
      },
      { h: 'Products' },
      {
        table: {
          head: ['Column', 'Meaning'],
          rows: [
            [
              'name *',
              'Product name (up to 150 characters). Existing products with the same name are updated.',
            ],
            ['category *', 'Name or slug of a category in the Categories sheet.'],
            ['price *', 'Selling price, whole rupees.'],
            ['compare_at_price', 'The "was" price. Only used when higher than price.'],
            [
              'cost_price',
              'Your purchase price, 0 up to 10,000,000. Blank keeps the saved value. Never shown to customers.',
            ],
            ['description', 'Up to 4,000 characters.'],
            ['images', 'Web addresses separated by commas or new lines. First is the cover.'],
            ['slug', 'Optional web address part; made from the name if empty.'],
            ['featured, active', 'yes / no. Featured = Recommended. Active = shown in store.'],
            ['stock', 'Only for products without rows in Variants (a single-option product).'],
            [
              'upcoming, launch_at, price_tba, show_before_launch',
              'Optional "coming soon" columns. upcoming = yes/no. launch_at = 2026-12-01 or 2026-12-01 18:00 (UTC); blank = date to be announced. price_tba = yes hides the price (price may stay blank). show_before_launch = no keeps it hidden until launch. Leave all four columns out to keep the current settings of existing products.',
            ],
            [
              'filter:Brand …',
              'One column per filter, named `filter:` plus its label. Put values separated by commas.',
            ],
          ],
        },
      },
      { h: 'Variants' },
      {
        table: {
          head: ['Column', 'Meaning'],
          rows: [
            ['product *', 'Product name or slug.'],
            ['size, color', 'Option 1 and option 2. May be blank.'],
            ['sku', 'Your own code.'],
            ['stock *', 'Units in stock.'],
            ['price', 'Optional price for this variant. Blank = the product price.'],
            ['cost_price', "Optional purchase price for this variant. Blank = the product's."],
          ],
        },
      },
      { h: 'Categories, Filters, HomeRows, Store' },
      {
        table: {
          head: ['Sheet', 'Columns'],
          rows: [
            ['Categories', 'name *, slug, image_url, sort_order, active'],
            [
              'Filters',
              'label *, display (chips / list / swatches), values (comma list; colours as Name:#hex), collapsed, active',
            ],
            [
              'HomeRows',
              'type (categories / rail / perks), title, source (newest, sale, recommended, category:slug)',
            ],
            [
              'Store',
              'Key / Value pairs: template, store_name, tagline, primary, accent, font, option1_label, option2_label, shipping_fee, free_shipping_over, whatsapp, email, phone, address, hours…',
            ],
          ],
        },
      },
    ],
  },
  {
    slug: 'data-sync',
    title: 'Moving data between D1 and Postgres',
    category: 'store',
    minutes: 4,
    level: 'Advanced',
    context: [],
    summary:
      'For whoever runs the deployment: copy the whole store between Cloudflare D1 and Postgres, either way, safely.',
    keywords: [
      'sync',
      'postgres',
      'neon',
      'd1',
      'database',
      'migrate',
      'backup',
      'copy',
      'developer',
      'deploy',
    ],
    related: ['import-excel'],
    body: [
      {
        note: 'This is a technical task for the person who deploys the store. Shop staff do not need it.',
      },
      {
        p: 'The command `npm run db:sync:d1-to-pg` copies everything (catalogue, customers, orders, promotions…) from D1 into Postgres. `npm run db:sync:pg-to-d1` does the reverse. Add `--remote` to use the deployed D1.',
      },
      {
        list: [
          '**Replace** (default): the target tables are emptied first, so the target ends up identical to the source.',
          '**--merge**: adds and updates rows by id and keeps rows that exist only in the target.',
          '**--init**: creates the tables first.',
          '**--dry**: only shows the row counts.',
        ],
      },
      {
        warn: 'Back up the target first when it holds real data. The command asks you to type "yes" before it writes anything.',
      },
    ],
  },
];
