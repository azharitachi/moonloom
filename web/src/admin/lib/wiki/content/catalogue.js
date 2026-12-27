export const catalogue = [
  {
    slug: 'add-product',
    title: 'Add a product',
    category: 'catalogue',
    minutes: 5,
    context: ['/admin/products', '/admin/products/new'],
    summary:
      'The product form field by field: name, category, prices, photos, variants, filters and visibility.',
    keywords: [
      'new product',
      'create product',
      'add item',
      'product form',
      'selling price',
      'description',
      'compare price',
      'was price',
    ],
    related: ['variants', 'photos', 'purchase-price-profit', 'fast-data-entry', 'field-limits'],
    body: [
      {
        p: 'Go to [Products](/admin/products) and press **Add product** (or press [[Alt+N]] on that page). The form is one long page of sections; the bar at the bottom shows whether there are unsaved changes.',
      },
      { h: 'Basics' },
      {
        table: {
          head: ['Field', 'What to enter', 'Limit'],
          rows: [
            [
              'Product name',
              'What shoppers see. Keep it short and specific: "Nova X1 5G", not "Phone".',
              '150 characters',
            ],
            ['Category', 'Pick one. Create categories first if the list is empty.', 'required'],
            [
              'Selling price',
              'What the customer pays, in whole rupees. Must be above 0.',
              'up to 10,000,000',
            ],
            [
              'Price before discount',
              'Optional "was" price. Shown crossed out next to the selling price. Must be higher than the selling price to show.',
              'up to 10,000,000',
            ],
            [
              'Purchase price',
              'Optional. What one item costs you. Never shown to customers. Powers the profit figures.',
              'up to 10,000,000',
            ],
            [
              'Description',
              'Details, materials, care. Plain text; blank lines make paragraphs.',
              '4,000 characters',
            ],
          ],
        },
      },
      {
        warn: 'A selling price of 0 or a missing category is refused when you save. The page scrolls to the message.',
      },
      { h: 'Photos' },
      {
        p: 'The first photo is the cover on cards and search results. See [Photos](/admin/help/photos).',
      },
      { h: 'Variants and stock' },
      {
        p: 'A product with no variants cannot be bought. Use **Create variants quickly** to generate every size and colour combination at once, or **Add a variant by hand**. Full details in [Variants, sizes and colours](/admin/help/variants).',
      },
      { h: 'Filters & attributes' },
      {
        p: 'Tick the Brand, Material or other tags that apply. Products without a tag do not appear when a shopper uses that filter. See [Filters](/admin/help/filters).',
      },
      { h: 'Visibility' },
      {
        list: [
          '**Show in store**: off keeps it as a draft. You keep everything; shoppers cannot see or buy it.',
          '**Recommended**: shown first when shoppers sort by Recommended and in featured rows on the home page.',
        ],
      },
      { h: 'Saving' },
      {
        keys: [
          [['Mod', 'S'], 'Save and go back to the list'],
          [
            ['Mod', 'Shift', 'S'],
            'Save and start a blank form for the next product (keeps the category)',
          ],
          [['Enter'], 'Move to the next field. On the very last field it saves'],
        ],
      },
      { try: { label: 'Add a product now', to: '/admin/products/new' } },
    ],
  },
  {
    slug: 'variants',
    title: 'Variants: sizes, colours and stock',
    category: 'catalogue',
    minutes: 5,
    context: ['/admin/products/new'],
    summary:
      'How variants work, how to create them quickly, price and stock per variant, and renaming "size" and "colour".',
    keywords: [
      'variant',
      'size',
      'colour',
      'color',
      'stock',
      'sku',
      'option',
      'combination',
      'generator',
      'storage',
      'sold out',
    ],
    related: ['add-product', 'stock', 'filters', 'fast-data-entry'],
    body: [
      {
        p: 'A variant is one thing a customer can actually buy: for example *Black, 128GB*. Each variant has its own stock, and optionally its own price, purchase price and SKU (your own code).',
      },
      { h: 'Where the choices come from' },
      {
        p: 'Sizes and colours are picked from the values you defined under [Filters](/admin/filters) (the built-in **Size** and **Colour** filters). That keeps spelling consistent, so shoppers see "Black" once, not "black", "Blk" and "Black ". Need a one-off? Choose **Something else…** in the dropdown and type it. **Pick from list** takes you back.',
      },
      {
        tip: 'The words "Size" and "Colour" are only defaults. A phone shop can call them "Storage" and "Colour"; set the names in Appearance → Brand & wording.',
      },
      { h: 'Create many at once' },
      {
        steps: [
          'Open **Create variants quickly**.',
          'Tick every size and every colour you sell.',
          'Enter the stock for each new variant and press the button.',
          'Three sizes times two colours creates six variants. Adjust individual stock afterwards.',
        ],
      },
      { h: 'Add or edit one by hand' },
      {
        p: 'On a wide screen the variants are laid out as a spreadsheet: one row each, with the columns Colour, Size, In stock, Price, Purchase price, SKU. Tab runs along the row. Pressing [[Enter]] in the last box of the last row adds a new variant and puts the cursor in it. [[Alt+V]] does the same from anywhere in the form.',
      },
      {
        table: {
          head: ['Column', 'Leave empty to…'],
          rows: [
            [
              'Price',
              "use the product's selling price. Fill it only when this variant costs more or less (a 256GB phone, an XL).",
            ],
            ['Purchase price', "use the product's purchase price."],
            ['SKU', 'have no code. Optional, up to 60 characters.'],
          ],
        },
      },
      { h: 'Stock' },
      {
        p: 'Each order reduces stock automatically. A variant at 0 shows as sold out and cannot be bought. If an order is cancelled, its items return to stock. A product whose variants are all at 0 shows **Sold out** on cards.',
      },
      {
        warn: 'Removing a variant that was already ordered does not change those orders; they keep what was bought.',
      },
      { h: 'Limits' },
      {
        p: 'Up to 100 variants per product, stock up to 100,000 each, option text up to 30 (size) and 40 (colour) characters.',
      },
    ],
  },
  {
    slug: 'photos',
    title: 'Photos',
    category: 'catalogue',
    minutes: 2,
    context: [],
    summary:
      'Uploading, pasting links, choosing the cover photo, adding a video and what works best.',
    keywords: [
      'image',
      'picture',
      'upload',
      'cover',
      'gallery',
      'url',
      'link',
      'r2',
      'video',
      'youtube',
      'vimeo',
    ],
    related: ['add-product'],
    body: [
      {
        p: 'You can add up to eight photos per product, either by **uploading** a file (JPEG, PNG or WebP) or by **pasting an image link** and pressing **Add link**.',
      },
      {
        list: [
          'The first photo is the **cover**. Use **Make cover** on any other photo to move it to the front.',
          'Portrait photos with a 4:5 shape fill the product cards best.',
          'Use the same background and angle for every product; the shop looks far more professional.',
          'Remove a photo with the cross on it.',
        ],
      },
      {
        p: 'A product can also have **one video**, shown under its photos. Upload a short MP4, WebM or MOV clip (up to 25 MB, about half a minute), or paste a **YouTube or Vimeo link**: that one plays inside your page and costs your store no bandwidth, so it is the better choice for anything longer.',
      },
      {
        note: 'Pasted links must stay online. If you link to another site and they delete the picture, your product loses it. Uploading keeps a copy with you.',
      },
    ],
  },
  {
    slug: 'purchase-price-profit',
    title: 'Purchase price and profit',
    category: 'catalogue',
    minutes: 4,
    context: ['/admin'],
    summary:
      'How to record what things cost you, how profit is calculated on the dashboard, and a calculator to plan your prices.',
    keywords: [
      'cost price',
      'margin',
      'profit',
      'earnings',
      'buying price',
      'markup',
      'calculator',
      'saved',
      'purchase',
    ],
    related: ['dashboard', 'profit-looks-wrong', 'how-discounts-combine'],
    body: [
      {
        p: 'The **selling price** is what the customer pays. The **purchase price** is what the item cost you. The difference is your profit. Enter purchase prices and the [Dashboard](/admin) will show real profit, not just sales.',
      },
      { widget: 'profit' },
      { h: 'Where to enter it' },
      {
        list: [
          'On the product form: **Purchase price**. The form shows your profit and margin per item as you type.',
          'On a variant that costs a different amount: its own **Purchase price** (empty = same as the product).',
          'In bulk: a `cost_price` column in the [Excel import](/admin/help/import-excel). A blank cell keeps the saved price.',
        ],
      },
      { h: 'How the dashboard works it out' },
      {
        p: 'For every order that was not cancelled: **profit = what items sold for − what they cost you − any order-level discount**. Item price cuts from sales are already in the price the customer paid, so they reduce profit automatically.',
      },
      {
        example: {
          title: 'Worked example',
          text: 'A phone sells for Rs. 50,000 and cost you Rs. 42,000. A 10% sale makes the customer price Rs. 45,000, so profit is Rs. 3,000 (margin 6.7%). With a Rs. 1,000 order coupon on top, profit is Rs. 2,000.',
        },
      },
      { h: 'Why the cost is saved on each order' },
      {
        p: 'When an order is placed, the purchase price at that moment is stored on the order line. If your supplier raises prices next month, past profit does not change.',
      },
      {
        warn: 'An order containing any item without a purchase price is left out of profit, and the dashboard says how many were skipped. That way profit is never a guess.',
      },
      {
        tip: 'Customers never see purchase prices anywhere: not in the shop, not in their order pages.',
      },
    ],
  },
  {
    slug: 'categories',
    title: 'Categories',
    category: 'catalogue',
    minutes: 2,
    context: ['/admin/categories'],
    summary: 'Create, order and hide the groups shoppers browse by.',
    keywords: ['category', 'group', 'menu', 'position', 'order', 'image', 'delete category'],
    related: ['add-product', 'filters'],
    body: [
      {
        p: 'Categories are the main way shoppers browse: they appear in the shop menu, as chips on the shop page, and as round shortcuts on the home page. Every product belongs to one category.',
      },
      {
        steps: [
          'Open [Categories](/admin/categories) and press **Add category** ([[Alt+N]]).',
          'Type the name (up to 80 characters). Optionally paste a square photo address for the home page shortcut.',
          '**Position** sets the order: lowest number first.',
          'Press **Save category** ([[Mod+S]]).',
        ],
      },
      { tip: 'Switch **Show in store** off to hide a category without deleting it.' },
      {
        warn: 'Deleting a category keeps its products, but they will no longer belong to any category and will be hard to find. Move them first.',
      },
    ],
  },
  {
    slug: 'filters',
    title: 'Filters shoppers use',
    category: 'catalogue',
    minutes: 4,
    context: ['/admin/filters'],
    summary:
      'Built-in and custom filters, how values work, how many you can have and how they look in the shop.',
    keywords: [
      'filter',
      'brand',
      'material',
      'attribute',
      'facet',
      'swatch',
      'chips',
      'collapsed',
      'show more',
    ],
    related: ['add-product', 'variants', 'appearance'],
    body: [
      {
        p: 'The filter panel on the shop page lets shoppers narrow the list. Four filters are built in and fill themselves from your data: **Category**, **Price** ranges, **Size** and **Colour**. You can add custom ones such as Brand or Material.',
      },
      { h: 'Create a custom filter' },
      {
        steps: [
          '[Filters](/admin/filters) → **New filter**.',
          'Name it (up to 40 characters), choose how it looks: **chips**, a **list** with checkboxes (best for many options) or **swatches** (colour dots).',
          'Type the options separated by commas and press Enter.',
          'Press **Create filter**.',
          'Open a product and tick the values that apply under **Filters & attributes**.',
        ],
      },
      {
        warn: 'A product with no tag for a filter never appears when a shopper picks any value of that filter. After creating a filter, tag your products.',
      },
      { h: 'Rules and limits' },
      {
        list: [
          'At most **10 filters in total**, including the four built-in ones.',
          'Up to 80 values per filter, 40 characters each.',
          'Each filter shows its 5 most popular values first, with **Show more** for the rest.',
          '**Collapsed** starts a rarely used filter closed. The switch hides a filter without deleting it.',
          'Use the arrows to change the order shoppers see.',
        ],
      },
      { h: 'How the panel looks' },
      {
        p: 'Left sidebar or a bar on top, boxed or plain, light, dark or custom colours: set them in the **Filter panel look** card at the bottom of the page. On phones, filters always open in a bottom sheet.',
      },
    ],
  },
  {
    slug: 'stock',
    title: 'Stock, sold out, hiding and deleting',
    category: 'catalogue',
    minutes: 3,
    context: [],
    summary: 'What each of "sold out", "hidden" and "deleted" does, and which one to choose.',
    keywords: [
      'out of stock',
      'sold out',
      'inventory',
      'hide product',
      'draft',
      'delete product',
      'low stock',
      'restock',
    ],
    related: ['variants', 'product-not-visible'],
    body: [
      {
        table: {
          head: ['You want to…', 'Do this', 'What happens'],
          rows: [
            [
              'Stop selling for now, keep everything',
              'Switch **Show in store** off',
              'Hidden from the shop and search. Easy to bring back.',
            ],
            [
              'Mark something as unavailable',
              'Set stock to 0',
              'Stays visible with a "Sold out" label; cannot be bought.',
            ],
            [
              'Remove it for good',
              '**Delete** on the product page',
              'A product that was never ordered is deleted. One that has orders or bookings is **archived** instead: gone from the shop and the lists, kept with your order history. Find it under the **Archived** filter; switch **Show in store** on and save to bring it back.',
            ],
          ],
        },
      },
      { h: 'Low stock' },
      {
        p: 'The [Dashboard](/admin) lists how many variants are running low so you can restock before they sell out.',
      },
      { h: 'Two people buying the last item' },
      {
        p: 'Stock is checked and reduced when the order is placed. If two customers order the very last unit within the same instant, the second may still go through; check pending orders for items at 0.',
      },
    ],
  },
];
