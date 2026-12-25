export const selling = [
  {
    slug: 'promotions',
    title: 'Promotions: sales, bundles and offers',
    category: 'selling',
    minutes: 6,
    context: ['/admin/promotions'],
    summary:
      'The four kinds of promotion, when to use each, how to set dates, and what shoppers see.',
    keywords: [
      'promotion',
      'discount',
      'sale',
      'bundle',
      'offer',
      'deal',
      'eid',
      'seasonal',
      'percentage',
      'badge',
      'schedule',
      'countdown',
    ],
    related: ['coupon-codes', 'how-discounts-combine', 'discount-not-applying'],
    body: [
      {
        p: 'Promotions are the discounts you run for special occasions. Create one in [Promotions](/admin/promotions) with **New promotion** ([[Alt+N]]). The first choice is what it applies to.',
      },
      {
        table: {
          head: ['Kind', 'Use it for', 'Discount types'],
          rows: [
            [
              'Product sale',
              'Take a percentage or an amount off one or more products.',
              'Percent off, Rs. off',
            ],
            [
              'Variant sale',
              'Discount only one exact size/colour of a product, for example clear the last Black / M.',
              'Percent off, Rs. off',
            ],
            [
              'Bundle',
              'Sell several products together for less. Needs at least two items (two of the same item is fine).',
              'Percent off the set, Rs. off the set, or a fixed set price',
            ],
            [
              'Whole order',
              'Money off the entire order, usually with a coupon code and a minimum order.',
              'Percent off, Rs. off',
            ],
          ],
        },
      },
      { h: 'Filling it in' },
      {
        steps: [
          'Pick the kind.',
          '**Name** (up to 80 characters) is what shoppers see. **Short note** (200) appears on the product and Offers pages. **Badge** (up to 20, like "EID SALE") is the tiny label on product cards. **Video** (optional) is an uploaded clip or a YouTube or Vimeo link, shown with the offer on the Offers page.',
          'Choose the products with the search box. For a variant sale or a bundle, also choose the exact variant (or leave "any variant" so the customer chooses).',
          'Set the **Percent** (1 to 95) or the **Amount**. The form shows a live example ("A Rs. 2,000 item becomes…").',
          'Set the dates, or press **Next 7 days** / **Next 30 days**, or **Always on**. It starts and stops by itself.',
          'Press **Save promotion** ([[Mod+S]]).',
        ],
      },
      { h: 'What shoppers see' },
      {
        list: [
          'A **badge** and the old price crossed out on product cards.',
          'A **deal banner with a countdown** on the product page when the offer has an end date.',
          'A **bundle card** where they can pick options and add the whole set in one click.',
          'The **Offers & deals** page lists everything running, with bundles.',
          'In the cart, the discount per line, the amount saved, and the promo code box.',
          'The receipt keeps every discount that was applied.',
        ],
      },
      { h: 'Pause, edit, delete' },
      {
        list: [
          '**Active** off pauses it without deleting.',
          'Editing a running promotion changes the shop straight away.',
          'Deleting stops it immediately. Past orders keep the discount they received.',
          'The list shows how many times a promotion has been used.',
        ],
      },
      { try: { label: 'Create a promotion', to: '/admin/promotions/new' } },
    ],
  },
  {
    slug: 'branches',
    title: 'Branches: orders go to the nearest store',
    category: 'selling',
    minutes: 4,
    context: ['/admin/branches'],
    summary:
      'For shops with physical stores: how delivery and pickup orders are routed, and how stock and staff logins work per branch.',
    keywords: [
      'branch',
      'branches',
      'pharmacy',
      'store',
      'pickup',
      'nearest',
      'location',
      'map',
      'staff',
      'stock per branch',
    ],
    related: ['orders', 'delivery-fees'],
    body: [
      {
        p: 'If you have physical stores, each one is a **branch**. Branches appear in the menu only when your service provider has switched them on for you.',
      },
      { h: 'Setting up' },
      {
        steps: [
          'Open [Branches](/admin/branches) and press **Add branch**.',
          'Type the name and address, then tap the map to put the pin on the shop door. The pin is what "nearest" is measured from.',
          'Choose **Delivers orders** and/or **Pickup**, a delivery distance (0 means no limit) and, if you want, a delivery fee for this branch.',
          'Open the branch again: **Stock** is what is on its shelves, **Staff** creates logins for the people who work there.',
        ],
      },
      { h: 'How orders are routed' },
      {
        list: [
          '**Delivery**: the shopper shares their location or drops a pin. The order goes to the nearest branch that delivers there and has every item.',
          '**Pickup**: the shopper chooses a branch that has everything. It is free and no address is needed.',
          'If no branch can serve a delivery, checkout tells the shopper why and offers pickup.',
        ],
      },
      { h: 'Stock' },
      {
        p: 'Stock is kept per branch; the number shoppers see is the total of your open branches. Orders take stock from their branch, and cancelling puts it back. In Excel use columns named `stock:<branch name>`.',
      },
      { h: 'Staff and moving orders' },
      {
        list: [
          'Staff sign in on the normal Log in page and see only their branch: orders (confirm, ready for pickup, collected) and stock.',
          'Open an order that is not shipped yet and use **Move to another branch** if the first branch cannot fill it.',
          'A branch with open orders cannot be deleted; switch it off instead.',
        ],
      },
      { try: { label: 'Open Branches', to: '/admin/branches' } },
    ],
  },
  {
    slug: 'coupon-codes',
    title: 'Coupon codes',
    category: 'selling',
    minutes: 3,
    context: [],
    summary:
      'Turn any promotion into a code, limit how often it can be used and require a minimum order.',
    keywords: [
      'coupon',
      'code',
      'promo code',
      'voucher',
      'usage limit',
      'minimum order',
      'first order',
    ],
    related: ['promotions', 'how-discounts-combine', 'discount-not-applying'],
    body: [
      {
        p: 'A promotion with no code applies automatically. Type a code in the **Code** box and it applies **only when the shopper enters that code** in the cart or at checkout.',
      },
      {
        list: [
          'Codes are 3 to 30 characters and are saved in capitals. **Suggest a code** makes one from the promotion name.',
          '**Usage limit** stops the code after that many orders (up to 1,000,000). Leave it empty for unlimited.',
          '**Minimum order** (whole-order promotions) means the code only works when the cart reaches that amount.',
          'Codes work on every kind of promotion, not only whole-order ones.',
        ],
      },
      {
        example: {
          title: 'A "first 100 customers" code',
          text: 'New promotion → Whole order → Percent 10 → Code WELCOME10 → Usage limit 100 → Minimum order 3,000. The 101st customer sees that the code is no longer valid.',
        },
      },
      { h: 'What the shopper sees' },
      {
        p: 'A **Have a promo code?** link in the cart opens a box. A wrong, expired or used-up code shows a plain message; a good one shows the saving straight away and can be removed again.',
      },
      {
        tip: 'The [Dashboard](/admin) counts the codes used, and **Given as discounts** shows how much money promotions have cost you.',
      },
    ],
  },
  {
    slug: 'how-discounts-combine',
    title: 'How discounts combine',
    category: 'selling',
    minutes: 4,
    context: [],
    summary:
      'The exact order in which the shop applies offers, so you can predict the price. Includes a preview calculator.',
    keywords: [
      'stack',
      'combine',
      'overlap',
      'order of discounts',
      'multiple offers',
      'best price',
      'engine',
      'rules',
    ],
    related: ['promotions', 'coupon-codes', 'purchase-price-profit'],
    body: [
      {
        p: 'Several promotions can be running at the same time. To keep prices fair and predictable, the shop always works in the same order, and the **server decides** the final price: nobody can edit a price in their browser.',
      },
      {
        steps: [
          '**Item offers first.** For every item in the cart, the shop picks the **single best** product or variant offer. Offers on the same item never add up; the customer gets whichever saves most.',
          '**Bundles next.** If the cart contains everything in a bundle, the bundle discount applies to those items.',
          '**One order-level discount last.** A whole-order promotion or a coupon code is applied to the total. Only one is used: the best one.',
        ],
      },
      {
        example: {
          title: 'Example',
          text: 'A Rs. 10,000 jacket has a 20% product sale and a Rs. 1,500 off sale on its Black variant. For a customer choosing Black, 20% saves Rs. 2,000 and the variant offer saves Rs. 1,500, so only the 20% is used and the jacket costs Rs. 8,000. The two never add up.',
        },
      },
      { widget: 'promo' },
      {
        note: 'The order stores the discount, the code and a note of which promotions applied, so past receipts never change when you edit a promotion later.',
      },
      {
        tip: 'If a customer says "my code did not work", see [A discount is not applying](/admin/help/discount-not-applying).',
      },
    ],
  },
  {
    slug: 'orders',
    title: 'Orders and statuses',
    category: 'selling',
    minutes: 4,
    context: ['/admin/orders'],
    summary:
      'Open an order, move it through its statuses, cancel it, and use the keyboard to do it quickly.',
    keywords: [
      'order',
      'status',
      'pending',
      'confirmed',
      'shipped',
      'delivered',
      'cancelled',
      'cancel order',
      'fulfil',
      'dispatch',
      'refund',
    ],
    related: ['emails', 'first-sale', 'customers'],
    body: [
      {
        p: '[Orders](/admin/orders) lists every order, newest first. Filter with the chips at the top (All, Pending, Confirmed…). Press Enter on a row, or click it, to open the order beside the list.',
      },
      {
        table: {
          head: ['Status', 'Meaning', 'Customer email'],
          rows: [
            ['pending', 'New order, not looked at yet.', 'none'],
            [
              'confirmed',
              'You accepted it and are preparing the parcel.',
              'yes (if emails are on)',
            ],
            ['shipped', 'The parcel is on its way.', 'yes'],
            ['delivered', 'The customer has received it.', 'yes'],
            ['cancelled', 'Order stopped. Items go back into stock.', 'yes'],
            [
              'returned',
              'Everything came back. Set through “Mark as returned”, not directly.',
              'yes',
            ],
          ],
        },
      },
      { h: 'Using the keyboard' },
      {
        keys: [
          [['↑', '↓'], 'Move between rows in the list'],
          [['Enter'], 'Open the highlighted order'],
          [['Alt', '1'], 'pending'],
          [['Alt', '2'], 'confirmed'],
          [['Alt', '3'], 'shipped'],
          [['Alt', '4'], 'delivered'],
          [['Alt', '5'], 'cancelled (asks you to confirm)'],
          [['Alt', '6'], 'returned (opens the return form)'],
          [['Esc'], 'Close the order'],
        ],
      },
      { h: 'What an order contains' },
      {
        p: 'The items with the price each customer actually paid (crossed-out original if it was on sale), any code and discount, delivery, the total, the payment method (cash on delivery or bank transfer) and the delivery address.',
      },
      {
        warn: 'Cancelling returns the items to stock and tells the customer. Cancelled orders are left out of revenue and profit.',
      },
      { note: 'Customers can also cancel a **pending** order themselves from their account page.' },
      { h: 'Shipping and tracking' },
      {
        p: 'Choosing **shipped** asks for the courier and tracking number. Both are optional, and you can pick “Ship without tracking”. For a courier that is not in the list, choose “Other courier”, type its name and paste its tracking page (write `{tracking_number}` where the number goes). Later, **Edit tracking** lets you correct it, and a switch emails the customer the new details. Customers see the courier, the number and a “Track your parcel” button in My account and in the shipped email.',
      },
      { h: 'Returns' },
      {
        p: 'Logged-in customers can ask to return items from a **delivered** order in My account, for as many days as you set under [Settings](/admin/settings) → Returns (0 switches it off). They choose the items and a reason. You then **Approve** or **Refuse** it (a refusal needs a reason the customer will read), and when the parcel is back you press **Mark as received**: enter the refund you paid, add a note, and choose whether the items go back into stock.',
      },
      {
        p: 'To record a return yourself (for example a guest order, or a customer who contacted you by phone), open the delivered order and press **returned**. When every item of an order has come back, the order becomes **returned** and is left out of revenue. Refunds are paid by you outside the store; the amount is saved and shown to the customer.',
      },
    ],
  },
  {
    slug: 'delivery-fees',
    title: 'Delivery fees, free delivery and contact details',
    category: 'selling',
    minutes: 2,
    context: ['/admin/settings'],
    summary:
      'Set the delivery charge, the free-delivery threshold and the WhatsApp number shoppers use.',
    keywords: [
      'shipping',
      'delivery charge',
      'free delivery',
      'whatsapp',
      'contact',
      'settings',
      'threshold',
    ],
    related: ['orders', 'appearance'],
    body: [
      { p: 'Open [Settings](/admin/settings) ([[Alt+S]]).' },
      {
        table: {
          head: ['Setting', 'What it does', 'Limit'],
          rows: [
            ['Delivery fee', 'Added to every order that is not free.', 'up to 100,000'],
            [
              'Free delivery above',
              'Orders at or above this amount get free delivery. Shoppers see a progress bar in the cart. Set 0 to turn it off.',
              'up to 10,000,000',
            ],
            [
              'WhatsApp number',
              'Digits only, with the country code and no plus sign, for example 923001234567. Shown on the order confirmation page.',
              '7 to 15 digits',
            ],
          ],
        },
      },
      {
        tip: 'The store name, logo and colours are not here: they live under [Appearance](/admin/appearance).',
      },
    ],
  },
  {
    slug: 'customers',
    title: 'Customers and their preferences',
    category: 'selling',
    minutes: 3,
    context: ['/admin/customers'],
    summary: 'Find a customer, see what they like and what they have bought.',
    keywords: [
      'customer',
      'account',
      'shopper',
      'preferences',
      'wishlist',
      'saved',
      'guest',
      'signup',
      'login',
    ],
    related: ['orders', 'emails'],
    body: [
      {
        p: 'Anyone who creates an account appears in [Customers](/admin/customers). Search by name, email or phone. Open a customer to see:',
      },
      {
        list: [
          'Their details and when they joined, orders placed and total spent.',
          '**Preferences** they saved: usual size and colour, preferred payment method, list or grid view.',
          '**Saved** items (their wishlist), useful to see what they are considering.',
          'Their order history.',
        ],
      },
      { h: 'Guests' },
      {
        p: 'Shoppers can check out without an account. Their orders appear in Orders but not in Customers. At checkout, a guest can choose a password to create an account at the same time.',
      },
      { tip: "Press [[Mod+K]] and type a customer's name or email to jump straight to them." },
    ],
  },
  {
    slug: 'dashboard',
    title: 'Reading the dashboard',
    category: 'selling',
    minutes: 3,
    context: ['/admin'],
    summary: 'What each number means and which period it covers.',
    keywords: [
      'dashboard',
      'revenue',
      'sales',
      'stats',
      'report',
      'low stock',
      'period',
      'discounts given',
    ],
    related: ['purchase-price-profit', 'profit-looks-wrong'],
    body: [
      {
        p: 'Choose **All time**, 7, 30 or 90 days with the selector at the top. Revenue, orders and profit follow that period; waiting orders, low stock and customers always show "right now".',
      },
      {
        table: {
          head: ['Number', 'Meaning'],
          rows: [
            ['Revenue', 'Total of orders that were not cancelled.'],
            [
              'Profit and margin',
              'Sales minus purchase prices minus discounts. See [Purchase price and profit](/admin/help/purchase-price-profit).',
            ],
            ['Given as discounts', 'Money promotions and codes took off prices in the period.'],
            ['Waiting to confirm', 'Pending orders. Start here every morning.'],
            ['Low stock variants', 'Variants with 3 or fewer left.'],
          ],
        },
      },
      {
        tip: 'A notice about missing purchase prices is not an error: it tells you how many orders are not in the profit figure yet.',
      },
    ],
  },
  {
    slug: 'till',
    title: 'Selling at the till (POS)',
    category: 'selling',
    minutes: 4,
    context: ['/admin/pos'],
    summary: "Cashier logins, shifts, barcodes, refunds and the day's takings.",
    keywords: [
      'pos',
      'till',
      'cashier',
      'barcode',
      'scanner',
      'shift',
      'receipt',
      'refund',
      'counter',
      'walk-in',
      'pin',
      'discount',
    ],
    related: ['orders', 'dashboard'],
    body: [
      {
        p: 'The till lets a cashier sell at the counter. It only appears when your service provider has switched it on. Each cashier works at **one branch** and sees only the till at `/pos`: no orders, no products, no settings.',
      },
      { h: 'Set up' },
      {
        list: [
          'Open [Till (POS)](/admin/pos) → **Cashiers** → Add cashier. Choose the branch, how much discount they may give alone, and whether they may refund alone.',
          'Under **Receipt & PIN** choose the paper (58 mm, 80 mm or A4), add shop details for the top and bottom of the receipt, and set a **manager PIN** (4 to 8 digits).',
          'Give each product variant a **barcode** (product form, or a `barcode` column in the Excel import). One code can belong to one item only.',
        ],
      },
      { h: 'A day at the till' },
      {
        list: [
          'The cashier signs in, counts the drawer and opens the shift.',
          'They scan or search, take payment (cash with change, card, wallet or a mix) and print the receipt.',
          'At the end they count the cash. If it does not match the expected amount they write a short note.',
        ],
      },
      { h: 'Discounts and refunds' },
      {
        p: "A discount above the cashier's limit, or a refund for a cashier who may not refund alone, needs your manager PIN typed on the till. Refunds go back the way the sale was paid, and items can be put back in stock. A counter sale is not changed in Orders: refund it at the till.",
      },
      { h: 'Takings' },
      {
        p: 'The **Takings** tab shows sales, refunds and net for any period (up to one year), by payment method, day and cashier, and every shift with its cash difference. If a cashier forgot to close a shift you can close it there.',
      },
      { tip: "Stock at the till is the branch's own stock. Set it under Branches → Stock." },
    ],
  },
  {
    slug: 'prescriptions',
    title: 'Prescriptions (pharmacy)',
    category: 'selling',
    minutes: 4,
    context: ['/admin/prescriptions'],
    summary:
      'Flag medicines, collect prescriptions online and at the till, and let a pharmacist approve them.',
    keywords: [
      'prescription',
      'pharmacy',
      'pharmacist',
      'medicine',
      'rx',
      'doctor',
      'register',
      'approve',
      'reject',
    ],
    related: ['till', 'orders'],
    body: [
      {
        p: "Prescriptions are an extra for pharmacies. It only appears when your service provider has switched it on. Medicines you flag need a doctor's prescription: shoppers upload it at checkout, and the order waits until a pharmacist approves it.",
      },
      { h: 'Set up' },
      {
        list: [
          'Open a product and turn on **Prescription required** (under Visibility).',
          'Open [Prescriptions](/admin/prescriptions) → **Pharmacists** → Add pharmacist. They sign in at the normal login page and see only prescriptions.',
        ],
      },
      { h: 'What happens to an order' },
      {
        list: [
          'The shopper uploads a photo or PDF, with the patient and doctor names.',
          'The order is placed and the stock is reserved, but it cannot be confirmed or shipped yet. You can still cancel it.',
          'A pharmacist opens it, checks it against the items, and approves (choosing how long it stays valid) or rejects with a reason.',
          'Approved: the order can go ahead. Rejected: the shopper sees your reason and uploads a new one.',
        ],
      },
      { h: 'At the counter' },
      {
        p: 'The till asks for a prescription when the cart has a flagged item. Pick a saved one by patient name or phone, or take a photo. A new photo needs the manager PIN, because the pharmacist on duty checks it on the spot. The receipt shows the patient and doctor.',
      },
      { h: 'The register' },
      {
        p: 'Prescriptions → **Register** lists every prescription-only item sold on an approved prescription, online and at the counter, for any period up to a year. Print it or save it as a CSV file.',
      },
      {
        tip: 'A prescription is saved for the shopper once it is approved, so repeat orders are approved straight away until it expires.',
      },
    ],
  },
  {
    slug: 'warehouse-stock',
    title: 'Warehouses, transfers and expiry',
    category: 'selling',
    minutes: 6,
    context: ['/admin/stock', '/admin/warehouses'],
    summary:
      'Hold stock in a warehouse, send it to branches, write off losses and watch expiry dates. Every change is recorded.',
    keywords: [
      'warehouse',
      'stock',
      'transfer',
      'request',
      'expiry',
      'expire',
      'batch',
      'write off',
      'damaged',
      'count',
      'receive',
      'delivery',
      'supplier',
      'minimum',
      'low stock',
      'fefo',
    ],
    related: ['branches', 'till', 'reports'],
    body: [
      {
        p: 'Warehouses are an extra for stores with more than one place that holds stock. It only appears when your service provider has switched it on, and it needs Branches. A warehouse holds stock but does not sell. Your branches sell.',
      },
      { h: 'Set up' },
      {
        list: [
          'Open [Warehouses](/admin/warehouses) and add your central warehouse. The first one you add is the central one. Add more if you have them.',
          'Give each warehouse its own logins under **Staff**. They sign in at the normal login page and see only their warehouse. Branch managers get the same Stock screen for their branch.',
          'Once warehouses are on, stock numbers can no longer be typed into a branch. Every change goes through **Receive**, **Transfer**, **Write off** or **Count**, so the history always adds up.',
          'A store with only branches (no warehouses) can get the same Receive, Count, Write off and Expiry tools: open [Branches](/admin/branches) and choose **Turn on stock tracking**. There are no Transfers without warehouses, a branch receives straight from its supplier. It cannot be turned off again.',
        ],
      },
      { h: 'Receiving stock' },
      {
        p: 'Open [Stock](/admin/stock) → **Receive stock** when a delivery arrives, at a warehouse or straight at a branch. Enter the quantity, the cost of one, and the supplier name and invoice number if you want them in your records. Tick **Update the purchase price** to use the new cost from now on. Suppliers are only a name here: orders, bills and payments to suppliers are not part of this store.',
      },
      { h: 'Asking for stock' },
      {
        list: [
          'Set a **minimum** and a **target** for a product at a place (Stock → **Set minimums**).',
          'When a place falls below its minimum, the **Transfers** tab shows a yellow note. Nothing is requested for you: press **Review and request these**, change the numbers, and send the request.',
          'The warehouse approves it, or approves less (the rest is closed), and marks it **sent**. The stock leaves the warehouse at that moment.',
          'The branch checks what arrived and confirms. If less arrived, the difference is recorded as missing and shows in Reports.',
          'A warehouse can also send stock without being asked, and warehouses can send to each other.',
        ],
      },
      { h: 'Expiry dates' },
      {
        p: 'Turn on **Has an expiry date** on a product (food, medicine, cosmetics). Its stock is then kept in batches, each with its own date. Enter the batch number and date when you receive it. The batch that expires first is sold first. A batch that passes its date is held back from sale by itself and shows under the **Expiry** tab, where you write it off.',
      },
      { h: 'Losses and counts' },
      {
        list: [
          '**Write off** stock that is damaged, expired, lost or stolen. Choose who bears the loss (your store, or the supplier who will credit you) and add a photo if you have one.',
          "A write-off waits for the owner's approval and the stock only goes down once approved. Under Stock → Settings you can set an amount below which write-offs approve themselves.",
          '**Count stock** lets you type what is really on the shelf. The difference is recorded as a correction. If you find more than the system says, it is saved at once. If you find fewer, it is saved at once when the missing items are worth no more than the limit in Settings; a bigger shortfall waits for the owner under **Write-offs & counts**, and the stock stays as it is until the owner approves.',
        ],
      },
      { h: 'Reports' },
      {
        p: "Stock → **Reports** shows what your stock is worth in each place, what is running low, losses by reason, place and who bears them, and transfers where less arrived than was sent. **History** shows every change to a product's stock, with who made it.",
      },
      {
        tip: 'Not included: supplier records, purchase orders, supplier bills and payments, shelf or bin locations, selling online straight from a warehouse, and demand forecasting.',
      },
    ],
  },
  {
    slug: 'reports',
    title: 'Reports',
    category: 'selling',
    minutes: 4,
    context: ['/admin/reports'],
    summary:
      'Sales, products, payments, discounts, returns, customers, cities and stock, with filters you can save as a link.',
    keywords: [
      'report',
      'reports',
      'sales',
      'profit',
      'filter',
      'csv',
      'export',
      'print',
      'refund',
      'net',
      'stock value',
      'cashier',
      'branch',
    ],
    related: ['orders', 'till'],
    body: [
      {
        p: 'Open [Reports](/admin/reports), pick a report from the row at the top, choose the dates, then narrow it with the filters. The address in your browser keeps your choices, so you can bookmark a view or send the link to a colleague.',
      },
      { h: 'The reports' },
      {
        list: [
          '**Sales summary**: sales, money paid back, net, average order, profit, a chart over time, best sellers and the busiest hours. Switch on *Compare with the period before* to see what changed.',
          '**Products**: what sold, how many, sales and profit. Choose one row per product or per size/colour.',
          '**Categories**, **Payments** (by method, and online or counter), **Discounts** (codes and promotions), **Returns & refunds**, **Customers** (who comes back), **Cities**.',
          '**Branches** and **Cashiers** appear when branches or the till are switched on.',
          "**Stock**: what is on the shelf, what it cost you and what it would sell for. It shows today's stock, so it has no dates.",
        ],
      },
      { h: 'How the numbers are worked out' },
      {
        list: [
          '**Sales** are orders that are not cancelled or returned. Choose *Every status* in the status filter to include them, or pick one status.',
          '**Net** is sales minus money paid back: refunds at the counter, and online returns once you mark them as received.',
          "**Profit** is item sales minus purchase price minus discounts, and minus any sales tax that is already inside your prices (that money is the tax authority's). An order with an item that has no purchase price is left out, and the report tells you how many.",
          'If your store charges sales tax, the **Sales tax** report adds up the tax collected by day.',
          'Dates are your own calendar days, up to one year at a time.',
        ],
      },
      { h: 'Save or print' },
      {
        p: '**Save as CSV** opens in Excel or Google Sheets and holds the table you see. **Print** gives a clean page without the filters.',
      },
      {
        tip: 'Counter sales appear in the same reports as online orders. Use the *Online / Counter* filter to separate them.',
      },
    ],
  },
  {
    slug: 'tax-authority',
    title: 'Reporting sales to PRA, SRB or KPRA',
    category: 'selling',
    minutes: 3,
    context: ['/admin/authority'],
    summary:
      'Send till sales to your provincial tax authority and print its invoice number and QR on the receipt.',
    keywords: [
      'pra',
      'srb',
      'kpra',
      'authority',
      'invoice number',
      'qr',
      'fiscal',
      'pos id',
      'token',
      'sindh',
      'punjab',
    ],
    related: ['sales-tax'],
    body: [
      {
        p: 'If your store charges Punjab, Sindh or Khyber Pakhtunkhwa sales tax, **Tax authority** appears in the menu. Register your point of sale with the authority first. It gives you a POS ID and a token, key or password.',
      },
      { h: 'Set it up' },
      {
        list: [
          'Open **Tax authority → Setup** and look at the business: it comes from **Sales tax**, so fill in the registration number there first.',
          'Open **Store default** (or a branch that has its own registration) and enter the POS ID and the credentials. They are stored encrypted and never shown again, only their last four characters.',
          'Punjab only: enter the PCT code of the services you sell.',
          'Start in **Practice**: a built-in test authority answers, so you can see the receipt. Then try **Authority test** with your test credentials, and finally **Live**.',
          'Turn on **Send till sales**.',
        ],
      },
      { h: 'Every day' },
      {
        list: [
          'The till sells as usual. The receipt shows the authority invoice number and a QR code customers can scan to verify it.',
          'If the authority cannot be reached, the sale still completes and the invoice waits. It is tried again automatically, and you can press **Send all waiting again**.',
          'A **Rejected** invoice shows the authority reason. Fix the cause (usually a missing detail) and press **Send again**.',
          'A refund is reported as a credit note. Sindh credit notes are not sent automatically: record the return in the SRB portal, then press **Dismiss**.',
        ],
      },
    ],
  },
  {
    slug: 'sales-tax',
    title: 'Sales tax: federal and provincial',
    category: 'selling',
    minutes: 4,
    context: ['/admin/tax'],
    summary:
      'How your store charges sales tax, what you can change yourself, and where the tax shows up.',
    keywords: [
      'tax',
      'sales tax',
      'gst',
      'fbr',
      'pra',
      'srb',
      'kpra',
      'bra',
      'provincial',
      'province',
      'punjab',
      'sindh',
      'rate',
      'ntn',
      'strn',
      'exempt',
    ],
    related: ['reports', 'purchase-price-profit'],
    body: [
      {
        p: 'When your store was set up, it was told which sales tax it charges: **none**, **federal** (goods, collected for the FBR) or **provincial** (services, collected by the province: Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan, or Islamabad). Only the person who runs your service can change that choice. A store that charges tax has a **Sales tax** page in the menu; a provincial store has no FBR page.',
      },
      { h: 'What you can change' },
      {
        list: [
          '**The rate.** Rates change with each Finance Act, so check the current one with your tax authority. The standard rate is shown beside yours, with a button to go back to it.',
          '**Whether prices include tax.** If they do, the shop shows how much of the price is tax and the customer pays the same. If they do not, the tax is added at checkout.',
          '**Tax on delivery.** Off by default.',
          '**Your registration number and business name.** Printed at the top of till receipts.',
          '**A rate for one product.** In the product form, *Tax rate (%)*. Leave it empty to use the store rate, or enter 0 for a tax-exempt product. In an Excel import, use the `tax_rate` column (16, 16% or Exempt).',
        ],
      },
      { h: 'Where it shows' },
      {
        p: 'On the cart and checkout, on the order and its email, on the till screen and receipt, in the **Sales tax** report and on the dashboard. Each order keeps the tax and rate it was charged, so changing the rate later never rewrites old orders or receipts.',
      },
      {
        note: 'Counter refunds give back the tax with the price. This page and the Sales tax report are a help for your records, not a tax return: confirm the figures with your accountant before you file.',
      },
    ],
  },
];
