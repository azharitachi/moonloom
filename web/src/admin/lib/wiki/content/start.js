// Block types: h, p, steps[], list[], tip, warn, note, example{title,text}, table{head,rows}, keys[[keys[],text]],
// try{label,to}, faq[[q,a]], terms[[term,text]], widget. Inline: **bold**, `code`, [text](/admin/path), [[Mod+K]] for keys.
export const start = [
  {
    slug: 'welcome',
    title: 'Welcome: your first hour',
    category: 'start',
    minutes: 5,
    context: ['/admin'],
    summary:
      'A checklist that takes a new store from empty to its first order, with a shortcut to every step.',
    keywords: [
      'getting started',
      'setup',
      'first steps',
      'new store',
      'checklist',
      'begin',
      'onboarding',
    ],
    related: ['tour', 'first-sale', 'add-product', 'fast-data-entry'],
    body: [
      {
        p: 'Everything you need to open for business is on this page. Work top to bottom; each step takes a few minutes, and the tick boxes remember where you got to (on this computer).',
      },
      { widget: 'checklist' },
      { h: 'How the pieces fit together' },
      {
        p: 'A **category** groups products (Phones, Dresses). A **product** has a selling price and one or more **variants**: each size and colour combination you stock, with its own stock count. **Filters** are the extra tags shoppers narrow by (Brand, Material). **Promotions** change prices for a while. **Orders** arrive from the shop and move from pending to delivered.',
      },
      {
        tip: 'In a hurry? Press [[Mod+K]], type what you want ("new product", "orders", a customer name) and press Enter. You never need to hunt through menus.',
      },
      { h: 'Where to learn more' },
      {
        list: [
          '[Find your way around the admin](/admin/help/tour): menus, top bar, search.',
          '[Add a product](/admin/help/add-product): the form, field by field.',
          '[Work faster with the keyboard](/admin/help/keyboard-basics): the shortcuts that matter for data entry.',
          '[Import from Excel](/admin/help/import-excel): load hundreds of products at once.',
        ],
      },
    ],
  },
  {
    slug: 'tour',
    title: 'Find your way around the admin',
    category: 'start',
    minutes: 3,
    summary:
      'The sidebar, the top bar, the phone layout, and the quickest ways to move between screens.',
    keywords: ['navigation', 'menu', 'sidebar', 'layout', 'tour', 'mobile', 'phone', 'where is'],
    related: ['command-palette', 'welcome', 'keyboard-basics'],
    body: [
      { h: 'The sidebar' },
      {
        p: 'The sidebar has three groups. **Sell**: Dashboard, Orders, Products, Promotions, Categories, Customers. **Storefront**: Filters, Appearance, Email. **Tools**: Import, Settings, and this Help section. On a phone the four busiest sections sit in a bar at the bottom and everything else is under **More**.',
      },
      { h: 'The top bar' },
      {
        list: [
          '**Jump to…** opens the command palette ([[Mod+K]]): one box to reach any page, product, customer or order.',
          '**Help** opens the guide for the page you are on, beside your work, without losing what you typed ([[Alt+H]]).',
          '**View store** opens the shop in a new tab so you can check your changes as a customer would.',
        ],
      },
      { h: 'Moving without the mouse' },
      {
        p: 'Every sidebar item has an Alt shortcut (hover it to see which). For example [[Alt+O]] opens Orders and [[Alt+P]] opens Products. The page heading is focused after each move, so you can start tabbing into the page straight away.',
      },
      { try: { label: 'Open the shortcut guide', to: '/admin/help/keyboard-basics' } },
      { h: 'The admin looks the same whatever your store looks like' },
      {
        p: 'The admin panel keeps its own fixed look. Changing colours or fonts in [Appearance](/admin/appearance) only changes what shoppers see.',
      },
    ],
  },
  {
    slug: 'first-sale',
    title: 'Make a test sale from start to finish',
    category: 'start',
    minutes: 6,
    context: [],
    summary:
      'Place an order as a customer, process it as the admin, and watch the dashboard react. The best way to learn the flow.',
    keywords: ['test order', 'practice', 'try', 'checkout', 'demo', 'cash on delivery'],
    related: ['orders', 'purchase-price-profit', 'delivery-fees'],
    body: [
      {
        p: 'Do this once before you launch. It takes five minutes and shows you exactly what customers and staff see.',
      },
      {
        steps: [
          'Open the store with **View store**, pick a product, choose a size and colour, and press **Add to cart**.',
          'Go to the cart. Try a promo code if you have created one. Then press **Checkout**, fill in your own details and press **Place order**.',
          'Back in the admin, open [Orders](/admin/orders) ([[Alt+O]]). Your order is at the top, marked **pending**.',
          'Open it. Press **confirmed**, then **shipped**, then **delivered** (or use [[Alt+2]], [[Alt+3]], [[Alt+4]]). Customers are emailed at each step if [emails](/admin/help/emails) are switched on.',
          'Open the [Dashboard](/admin). Revenue, orders and (if the products have purchase prices) profit now include your order.',
          'Delete nothing: cancel the test order with [[Alt+5]]. Its items go back into stock.',
        ],
      },
      {
        tip: 'Use your own phone number and email for the test so the confirmation messages reach you.',
      },
      { note: 'A cancelled order is left out of revenue and profit.' },
    ],
  },
  {
    slug: 'subscription',
    title: 'Your subscription and renewing it',
    category: 'start',
    minutes: 2,
    context: ['/admin'],
    summary:
      'Where to see how long your store is paid up for, what happens when it ends, and how to renew.',
    keywords: [
      'subscription',
      'renew',
      'expire',
      'expiry',
      'valid until',
      'days left',
      'support',
      'locked out',
      'cannot login',
      'maintenance',
    ],
    related: ['tour', 'welcome'],
    body: [
      {
        p: 'Your store runs on a subscription. The date it is paid up to is always visible: the pill in the top bar and the card at the bottom of the left menu (on a phone, the pill shows it).',
      },
      { h: 'When it is about to end' },
      {
        p: 'Fourteen days before the end, a notice appears at the top of every admin page with the support contact. The pill turns amber, then red in the last three days.',
      },
      { h: 'When it has ended' },
      {
        list: [
          'The admin cannot be signed in to. The login page says the subscription has ended and shows who to contact.',
          'Shoppers see a friendly "We will be right back" page instead of the store. They are not told why.',
          'Nothing is deleted. Products, orders and customers are all kept and appear again as soon as it is renewed.',
        ],
      },
      { h: 'How to renew' },
      {
        steps: [
          'Contact support using the details on the notice or the login page, and arrange payment.',
          'Support extends the subscription on their side. You do not need to do anything or redeploy.',
          'Sign in again. On the login page you can press "I have renewed" to get the form back.',
        ],
      },
      {
        tip: 'Renewing early never loses time: the new period is added after your current end date.',
      },
    ],
  },
];
