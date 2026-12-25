export const keyboard = [
  {
    slug: 'keyboard-basics',
    title: 'Work faster with the keyboard',
    category: 'keyboard',
    minutes: 4,
    context: [],
    summary:
      'Every shortcut in one place, how they are chosen to avoid typing accidents, and the habits that save the most time.',
    keywords: [
      'keyboard',
      'shortcut',
      'hotkey',
      'keys',
      'alt',
      'ctrl',
      'tab',
      'enter',
      'speed',
      'data entry',
      'cheat sheet',
      'no mouse',
    ],
    related: ['command-palette', 'fast-data-entry', 'keyboard-practice'],
    body: [
      {
        p: 'The whole admin can be used without the mouse. Shortcuts always use **Alt** or **Ctrl** (⌘ on a Mac) together with a letter, so typing a normal word into a box can never trigger one by accident. Press [[Mod+/]] anywhere for this list.',
      },
      { h: 'Jump anywhere' },
      {
        keys: [
          [
            ['Mod', 'K'],
            'Command palette: type a page, product, customer, order or help article, then Enter',
          ],
          [['Alt', '/'], 'Jump into the search box of the page you are on'],
          [['Alt', 'H'], 'Help for the page you are on'],
          [['Mod', '/'], 'This shortcut list'],
          [['Alt', 'D'], 'Dashboard'],
          [['Alt', 'O'], 'Orders'],
          [['Alt', 'P'], 'Products'],
          [['Alt', 'R'], 'Promotions'],
          [['Alt', 'C'], 'Categories'],
          [['Alt', 'U'], 'Customers'],
          [['Alt', 'F'], 'Filters'],
          [['Alt', 'A'], 'Appearance'],
          [['Alt', 'E'], 'Email'],
          [['Alt', 'I'], 'Import'],
          [['Alt', 'S'], 'Settings'],
          [['Alt', 'W'], 'Help & wiki'],
        ],
      },
      { h: 'Create and save' },
      {
        keys: [
          [['Alt', 'N'], 'New product / category / promotion / filter, depending on the page'],
          [['Mod', 'S'], 'Save the form or panel that is open'],
          [['Mod', 'Shift', 'S'], 'Save and start the next product'],
          [['Esc'], 'Close a panel, a dropdown or this guide'],
          [['Alt', 'V'], 'Add a variant and jump into it'],
        ],
      },
      { h: 'Inside forms' },
      {
        keys: [
          [
            ['Enter'],
            'Next field (like a spreadsheet). In the last field it saves. In a multi-line box it starts a new line',
          ],
          [['Tab'], 'Next field; Shift + Tab goes back'],
          [['↑', '↓'], 'Choose in a dropdown; type a letter to jump'],
          [['Space'], 'Switch on/off or press a button'],
          [['←', '→'], 'Segmented choices such as Percent / Rs. off'],
        ],
      },
      { h: 'Lists' },
      {
        keys: [
          [['↑', '↓'], 'Move between rows (Tab into the first row first)'],
          [['Enter'], 'Open the row'],
          [['Alt', '1…5'], 'On an open order: pending, confirmed, shipped, delivered, cancelled'],
        ],
      },
      {
        tip: 'On a Mac, ⌘ replaces Ctrl and ⌥ replaces Alt. The shortcut guide always shows the right symbols for your computer.',
      },
      { try: { label: 'Practise the shortcuts', to: '/admin/help/keyboard-practice' } },
    ],
  },
  {
    slug: 'command-palette',
    title: 'The command palette',
    category: 'keyboard',
    minutes: 2,
    context: [],
    summary: 'One box that finds every page, product, customer, order and help article.',
    keywords: [
      'palette',
      'jump',
      'search everything',
      'quick open',
      'ctrl k',
      'spotlight',
      'go to',
    ],
    related: ['keyboard-basics', 'tour'],
    body: [
      { p: 'Press [[Mod+K]] (or the **Jump to…** button) and start typing. Results are grouped:' },
      {
        table: {
          head: ['Group', 'Examples to type'],
          rows: [
            ['Go to', '"ord", "promo", "settings": every admin page'],
            ['Do', '"new product", "import", "view store", "log out"'],
            ['Products', 'Part of a product name'],
            ['Customers', 'A name, email or phone'],
            ['Recent orders', "An order number or the customer's name"],
            ['Help', 'A question: "free delivery", "cost price"'],
          ],
        },
      },
      {
        p: 'Use [[↑]] and [[↓]] to choose, [[Enter]] to open, [[Esc]] to close. Focus returns to where you were if you close it without choosing.',
      },
      {
        tip: 'Typing two or three letters of a page name and pressing Enter is usually the fastest way to move: "ord⏎" for Orders.',
      },
    ],
  },
  {
    slug: 'fast-data-entry',
    title: 'Fast data entry: a workflow for entering many products',
    category: 'keyboard',
    minutes: 5,
    level: 'Intermediate',
    context: [],
    summary:
      'A step-by-step routine for typing in a catalogue quickly, using Save & add another, the variant row, and Enter to move.',
    keywords: [
      'data entry',
      'bulk',
      'many products',
      'fast',
      'workflow',
      'save and add another',
      'enter key',
      'typing',
      'productivity',
      'spreadsheet',
    ],
    related: ['keyboard-basics', 'add-product', 'variants', 'import-excel'],
    body: [
      {
        p: 'For a few dozen products, typing them in can be quicker than preparing an Excel file. Here is the routine that needs the fewest key presses. (For hundreds, use the [Excel import](/admin/help/import-excel).)',
      },
      {
        steps: [
          'Press [[Alt+P]] then [[Alt+N]] to open a blank product form. The cursor is in **Product name**.',
          'Type the name and press [[Enter]]. Enter moves to the next field, like a spreadsheet. On the **Category** dropdown just type the first letters of the name (it selects as you type), then press [[Tab]].',
          'Fill the prices with Enter between them: selling price, price before discount, purchase price.',
          'Paste the photo link into the link box and press Enter.',
          'In **Create variants quickly** tick the sizes and colours with [[Space]] and press the create button, **or** press [[Alt+V]] to add variants by hand.',
          'In the variant row, Tab runs along Colour, Size, In stock, Price, Purchase price, SKU. Press [[Enter]] in the last box to add the next variant row.',
          'Press [[Mod+Shift+S]] to **Save & add another**. The form clears for the next product but keeps the category you just used.',
        ],
      },
      {
        tip: 'Do all products of one category in a row. Because Save & add another keeps the category, you skip a dropdown each time.',
      },
      {
        warn: 'Enter saves the form from the very last field. If you are unsure where you are, press Esc and use Tab instead.',
      },
      { h: 'Avoiding mistakes' },
      {
        list: [
          'Number boxes never change when the mouse wheel passes over them.',
          'The server rejects impossible values, such as a price above ten million, with a message on the page.',
          'After saving, press [[Alt+P]] and check the count at the top of the list.',
        ],
      },
    ],
  },
  {
    slug: 'keyboard-practice',
    title: 'Keyboard practice',
    category: 'keyboard',
    minutes: 3,
    context: [],
    summary:
      'An interactive trainer: press each shortcut and watch it tick off. Nothing is saved or changed.',
    keywords: ['practice', 'train', 'learn shortcuts', 'game', 'exercise', 'sandbox'],
    related: ['keyboard-basics'],
    body: [
      {
        p: 'Press the shortcuts below. While this page is open they only light up here; they do not take you anywhere or change anything. Try to tick them all without the mouse.',
      },
      { widget: 'practice' },
    ],
  },
];
