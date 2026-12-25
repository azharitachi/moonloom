"""Builds web/public/full-store.xlsx - ONE workbook that sets a local store up with every feature the import can do:
catalogue, store look, 2 branches with per-branch stock, 2 cashiers per branch, branch managers, pharmacists, promotions and coupons.
Run:  python3 scripts/make-full-store-xlsx.py        (needs openpyxl)
Import it in Admin > Import (Replace catalogue for a clean start)."""
import re
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

HEAD = PatternFill('solid', fgColor='1F2A44'); HEAD_FONT = Font(bold=True, color='FFFFFF')
wb = Workbook(); first = [True]

def sheet(name, headers, rows, widths=None):
    ws = wb.active if first[0] else wb.create_sheet(); first[0] = False
    ws.title = name; ws.append(headers)
    for c in ws[1]: c.fill = HEAD; c.font = HEAD_FONT
    for r in rows: ws.append(r)
    ws.freeze_panes = 'A2'
    for i, h in enumerate(headers, 1): ws.column_dimensions[get_column_letter(i)].width = (widths or {}).get(h, max(12, min(40, len(str(h)) + 4)))
    for row in ws.iter_rows(min_row=2):
        for c in row: c.alignment = Alignment(vertical='top', wrap_text=True)
    return ws

def ean(n):  # a valid EAN-13 from a 12-digit stem
    s = str(n).zfill(12); t = sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(s)); return s + str((10 - t % 10) % 10)
def slugify(t): return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
img = lambda s: f'https://picsum.photos/seed/{s}-1/700/900, https://picsum.photos/seed/{s}-2/700/900'

# ---------------- Read me ----------------
ws = wb.active; ws.title = 'Read me'; first[0] = False
lines = [
 ('Moonloom Mart - a full local test store', True),
 ('Admin > Import > choose this file > "Check file" > "Import now". Pick "Replace catalogue" for a clean start (orders are kept).', False),
 ('', False),
 ('What this file sets up', True),
 ('Store look and settings: template, colours, font, hero, announcement bar, listing style, filter position, option names (Size / Colour), currency, shipping fee and free-shipping limit, contact details.', False),
 ('Home page rows: category tiles, "New arrivals", perks, "Deals", a category rail, "Our picks".', False),
 ('7 categories (one inactive/hidden), 4 custom filters (list, chips) plus colour swatches and sizes on the built-in filters.', False),
 ('Products: single-option products, products with size/colour variants, variant-specific prices and purchase prices, compare-at (sale) prices, barcodes and SKUs.', False),
 ('Stock cases: plenty, low (5 or fewer), one variant sold out, a whole product sold out.', False),
 ('Visibility: featured products, a hidden (inactive) product.', False),
 ('Profit: most products have a purchase price; two do not (so the Reports "left out of profit" note shows).', False),
 ('Coming soon: a dated launch with a price, a dated launch with the price not announced, a launch with the date to be announced, and one not shown before launch.', False),
 ('Pharmacy: products marked rx_required = yes. They only ask for a prescription once the pharmacy extra is switched on by the service owner.', False),
 ('', False),
 ('Branches: Gulberg (delivers and pickup), DHA (delivers and pickup) and Johar Town (pickup only, no delivery), each with its own stock (the stock:<Branch> columns on Products and Variants). Some items are held at one branch only.', False),
 ('Warehouses: Central Warehouse and North Warehouse (stock:<Warehouse> columns), a storekeeper login for each, minimum/target levels for about 15 items (StockLevels sheet; several start below their minimum so "Running low" has suggestions) and 8 perishable products marked has_expiry = yes. One product (Bulk Rice) exists only in the warehouses. Needs the Warehouses add-on (and Branches).', False),
 ('People: 2 cashiers in each branch (6 in total, with different discount limits and refund rights), one branch manager per branch (3), 2 pharmacists and 2 storekeepers. All passwords are on the "Demo logins" sheet: use this file for local testing only.', False),
 ('Promotions: product, variant, bundle, order-wide, a scheduled winter sale, one that has ended and one switched off. Coupons: percent, amount with a minimum order, one-time use, one that has expired, and one switched off.', False),
 ('FBR (Pakistan): every product carries sample hs_code, tax_rate, fbr_unit and sale_type columns (medicines and grocery as exempt, the rest at 18%), the FBR sheet holds a sample business and defaults, and FBROutlets gives each branch a POS ID. They need the FBR add-on in the Console (practice mode needs no token). The NTN and HS codes are samples: replace them with your own before using real FBR tokens.', False),
 ('Similar products: the Classic Cotton family (Tee, Polo, Henley, Long Sleeve, V-Neck) and the Steel family (Water Bottle, Lunch Box, Fry Pan) share category, brand, material and price range, so each shows the others under Similar products (a sold-out one is listed last). npm run demo then adds shoppers who browse in groups, so product pages also show "People who viewed this also viewed".', False),
 ('Edge cases: an Urdu + English product name, a very long name and description, a Rs. 189,999 item, ten-variant sneakers, items only one branch stocks.', False),
 ('', False),
 ('Make the demo come alive (second step)', True),
 ('This file sets the shop up: catalogue, branches, warehouses, stock and every staff login. An Excel import cannot create orders, shoppers, prescriptions, till sales or stock transfers, so a script does that part. After the import, run:   npm run demo   (or  node scripts/demo-activity.mjs --url=http://localhost:8787 --admin-email=you@example.com --admin-password=...).', False),
 ('What it creates, by user:', False),
 ('Shoppers (Sara, Ali, Hina, a guest): orders pending, confirmed, shipped, delivered and cancelled; pickup at a branch; coupons and a bundle deal; an Urdu-named product, the long-named shawl and the Rs. 189,999 hub; three return requests (approved, refused, waiting). Pharmacy: a prescription approved, one refused, two waiting in the queue.', False),
 ('Cashiers (all six): Ayesha has a busy open shift (cash, card, wallet, split payment, discount, coupon, refund, a held cart); Bilal closed exactly; Sana closed Rs. 100 short with a note; Hamza has an open shift; Maryam closed Rs. 50 over; Usman has an empty till.', False),
 ('Branch managers and storekeepers: deliveries with expiry dates (6, 12, 20, 75 and 240 days), requests waiting, approved, on the way, received, received short, refused and cancelled, a warehouse-to-warehouse transfer, write-offs waiting / approved / refused / small enough to approve themselves, and a stock count with a difference.', False),
 ('The script asks for your admin email and password (default admin@moonloom.pk / ChangeMe123!). It refuses to run twice (add --again to force it). Starting over: Admin > Settings > Danger zone > Clear all store data (you type delete to confirm), then import this file and run the demo again.', False),
 ('', False),
 ('Switch the add-ons on BEFORE importing', True),
 ('Branches, Cashiers, BranchStaff and Pharmacists need their add-ons (Branches, Till, Prescriptions); the FBR and FBROutlets sheets need the FBR add-on, which only the service owner can switch on. If one is off, its sheet is skipped and the import tells you. Needed limits: 3 branches, 6 cashiers (or unlimited).', False),
 ('Local stores: Console > the store > Add-ons (or the commands in the README), then import this file again. Re-importing is safe: rows are matched by name / email / code and updated.', False),
 ('', False),
 ('Logins created by this file (password in brackets)', True),
 ('Cashiers (till):  cashier1/cashier2@moonloom-mart.example (Gulberg)   cashier3/cashier4 (DHA)   cashier5/cashier6 (Johar Town)   [Cashier@123]', False),
 ('Branch managers:  manager.gulberg@, manager.dha@, manager.johar@moonloom-mart.example   [Manager@123]', False),
 ('Storekeepers:     store.central@moonloom-mart.example, store.north@moonloom-mart.example   [Store@123]', False),
 ('Pharmacists:      pharmacist1@moonloom-mart.example, pharmacist2@moonloom-mart.example   [Pharma@123]', False),
 ('Customers and orders are real shop data, not import data. Place a few orders in the shop to see Reports fill up.', False),
 ('Images use picsum.photos placeholders and need an internet connection. Replace them with your own links when you like.', False),
]
for i, (t, b) in enumerate(lines, 1):
    c = ws.cell(row=i, column=1, value=t); c.font = Font(bold=b, size=14 if i == 1 else 11); c.alignment = Alignment(wrap_text=True, vertical='top')
ws.column_dimensions['A'].width = 140

# ---------------- Store ----------------
store = [
 ('template', 'general', ''), ('store_name', 'Moonloom Mart', ''), ('tagline', 'Everything for home, health and you', ''), ('mark', '🌙', ''), ('logo_url', '', ''),
 ('primary', '#14532d', ''), ('accent', '#f59e0b', ''), ('font', 'dmsans', ''),
 ('announcement', 'Free delivery over {freeShipping} · Pay on delivery across Pakistan', ''),
 ('hero_kicker', 'This week', ''), ('hero_title', 'Daily needs, delivered fresh.', ''),
 ('hero_text', 'Medicines, beauty, home and gadgets from one trusted shop.', ''), ('hero_button_text', 'Shop new in', ''), ('hero_button_link', '/shop?sort=newest', ''),
 ('listing_style', 'grid', 'grid | list | magazine | masonry | showcase | compact'), ('filter_position', 'side', 'side | top'),
 ('option1_label', 'Size', ''), ('option2_label', 'Colour', ''), ('currency_symbol', 'Rs.', ''), ('search_placeholder', 'Medicines, shirts, gadgets…', ''),
 ('shipping_fee', 250, ''), ('free_shipping_over', 5000, ''),
 ('whatsapp', '923001234567', ''), ('email', 'hello@moonloom-mart.example', ''), ('phone', '+92 300 1234567', ''),
 ('address', '21 Mall Road, Lahore', ''), ('hours', 'Daily, 9am-10pm', ''), ('footer_about', 'A friendly neighbourhood shop, now online.', ''),
]
sheet('Store', ['Key', 'Value', 'Notes'], store, {'Key': 22, 'Value': 60, 'Notes': 40})
sheet('HomeRows', ['type', 'title', 'source'], [
 ('categories', '', ''), ('rail', 'New arrivals', 'newest'), ('perks', '', ''), ('rail', 'Deals', 'sale'),
 ('rail', 'Pharmacy', 'category:pharmacy'), ('rail', 'Our picks', 'recommended')], {'type': 16, 'title': 28, 'source': 26})

# ---------------- Categories ----------------
cats = [('Pharmacy', 1, 'yes'), ('Fashion', 2, 'yes'), ('Electronics', 3, 'yes'), ('Home & Kitchen', 4, 'yes'), ('Beauty & Care', 5, 'yes'), ('Grocery', 6, 'yes'), ('Winter Clearance', 7, 'no')]
sheet('Categories', ['name', 'slug', 'image_url', 'sort_order', 'active'], [(n, slugify(n), f'https://picsum.photos/seed/cat-{slugify(n)}/600/600', o, a) for n, o, a in cats], {'name': 22, 'slug': 20, 'image_url': 50})

# ---------------- Filters ----------------
sheet('Filters', ['label', 'display', 'values', 'collapsed', 'active'], [
 ('Brand', 'list', 'Moonloom, Shifa Care, Urban Thread, Volt, Kito, Zest, Hearth', 'no', 'yes'),
 ('Type', 'chips', 'Medicine, Supplement, Clothing, Gadget, Kitchen, Skincare, Food', 'no', 'yes'),
 ('Material', 'chips', 'Cotton, Denim, Steel, Ceramic, Plastic', 'yes', 'yes'),
 ('Form', 'chips', 'Tablet, Syrup, Cream, Drops', 'yes', 'yes'),
 ('Colour', '', 'Black:#111111, White:#f5f5f5, Blue:#2563eb, Red:#dc2626, Green:#16a34a, Beige:#d6c7a1', '', ''),
 ('Size', '', 'S, M, L, XL, 40, 41, 42, 43, 44, 250ml, 500ml, 1L', '', ''),
], {'label': 18, 'display': 12, 'values': 90})

# ---------------- Products ----------------
GB, DB, JB = 'Gulberg Branch', 'DHA Branch', 'Johar Town Branch'
WC, WN = 'Central Warehouse', 'North Warehouse'
# name, category, price, compare, cost (None = no purchase price), brand, type, material, dosage, desc, extra{}
P = []
def add(name, cat, price, compare, cost, brand, typ, material='', dosage='', desc='', **x): P.append(dict(name=name, cat=cat, price=price, compare=compare, cost=cost, brand=brand, typ=typ, material=material, dosage=dosage, desc=desc, **x))
# Pharmacy (rx_required on medicines)
add('Amoxicillin 500mg Capsules', 'pharmacy', 380, None, 250, 'Shifa Care', 'Medicine', dosage='Tablet', desc='Antibiotic. Needs a doctor\'s prescription.', rx='yes', stock=120, barcode=ean(890100000001), expiry=True)
add('Cetirizine 10mg Tablets', 'pharmacy', 120, None, 70, 'Shifa Care', 'Medicine', dosage='Tablet', desc='Allergy relief.', stock=300, barcode=ean(890100000002), expiry=True)
add('Insulin Pen (needs a prescription)', 'pharmacy', 2400, None, 1900, 'Shifa Care', 'Medicine', dosage='Drops', desc='Prescription-only.', rx='yes', stock=4, barcode=ean(890100000003))
add('Cough Syrup 100ml', 'pharmacy', 220, 260, 140, 'Shifa Care', 'Medicine', dosage='Syrup', desc='Soothing cough syrup.', stock=60, barcode=ean(890100000004), featured='yes', expiry=True)
add('Vitamin C 1000mg (30 tablets)', 'pharmacy', 950, 1100, 600, 'Moonloom', 'Supplement', dosage='Tablet', desc='Daily immune support.', stock=45, featured='yes', barcode=ean(890100000005), expiry=True)
add('Antiseptic Cream 30g', 'pharmacy', 180, None, None, 'Shifa Care', 'Medicine', dosage='Cream', desc='For minor cuts and burns. (No purchase price on purpose.)', stock=80, barcode=ean(890100000006))
# Fashion: size x colour variants, variant prices
add('Classic Cotton Tee', 'fashion', 1490, 1790, 700, 'Urban Thread', 'Clothing', 'Cotton', desc='Soft everyday tee.', featured='yes', variants='tee')
add('Slim Denim Jeans', 'fashion', 3990, 4590, 2100, 'Urban Thread', 'Clothing', 'Denim', desc='Stretch denim, slim fit.', variants='jeans')
add('Winter Puffer Jacket', 'fashion', 7990, 9990, 4800, 'Urban Thread', 'Clothing', 'Plastic', desc='Warm and light.', variants='jacket')
add('Canvas Tote Bag', 'fashion', 990, None, 420, 'Urban Thread', 'Clothing', 'Cotton', desc='Single option product.', stock=35)
# A family of alike products: same category, brand, material and price range, and shared words in the name.
# Open any one of them and "Similar products" shows the others; the Rs. 189,999 hub and the Urdu tea have no close relatives.
add('Classic Cotton Polo', 'fashion', 1690, 1990, 800, 'Urban Thread', 'Clothing', 'Cotton', desc='Same family as the Classic Cotton Tee: shows in its Similar products.', stock=25)
add('Classic Cotton Henley', 'fashion', 1790, None, 850, 'Urban Thread', 'Clothing', 'Cotton', desc='Same family as the Classic Cotton Tee.', stock=18)
add('Classic Cotton Long Sleeve Tee', 'fashion', 1890, 2190, 900, 'Urban Thread', 'Clothing', 'Cotton', desc='Same family as the Classic Cotton Tee.', stock=0)
add('Classic Cotton V-Neck Tee', 'fashion', 1390, None, 650, 'Urban Thread', 'Clothing', 'Cotton', desc='Same family; sold out on purpose (similar products still lists it, last).', stock=0)
add('Steel Lunch Box', 'home-kitchen', 1590, None, 700, 'Hearth', 'Kitchen', 'Steel', desc='Same family as the Steel Water Bottle.', stock=30)
# Electronics
add('Volt Wireless Earbuds', 'electronics', 8999, 10999, 5500, 'Volt', 'Gadget', 'Plastic', desc='Noise cancelling earbuds.', stock=14, featured='yes', barcode=ean(890200000001))
add('Kito Power Bank 20000', 'electronics', 5499, None, 3600, 'Kito', 'Gadget', 'Plastic', desc='Fast charging power bank.', stock=3, barcode=ean(890200000002))
add('Volt Smart Plug (2 pack)', 'electronics', 3499, 3999, 2000, 'Volt', 'Gadget', 'Plastic', desc='Wi-Fi smart plugs.', stock=0, barcode=ean(890200000003))
add('Kito USB-C Cable 2m', 'electronics', 1299, 1599, None, 'Kito', 'Gadget', 'Plastic', desc='Braided 100W cable. (No purchase price on purpose.)', stock=75)
# Home & Kitchen
add('Steel Water Bottle', 'home-kitchen', 1790, None, 800, 'Hearth', 'Kitchen', 'Steel', desc='Keeps drinks cold for 24 hours.', variants='bottle')
add('Ceramic Dinner Set (16 pcs)', 'home-kitchen', 8990, 10990, 5200, 'Hearth', 'Kitchen', 'Ceramic', desc='Service for four.', stock=9, featured='yes')
add('Non-stick Fry Pan 28cm', 'home-kitchen', 2490, 2990, 1300, 'Hearth', 'Kitchen', 'Steel', desc='Even heating, easy to clean.', stock=22)
# Beauty
add('Hydrating Face Cream 50ml', 'beauty-care', 1290, 1590, 600, 'Zest', 'Skincare', dosage='Cream', desc='Daily moisturiser.', stock=40, barcode=ean(890300000001), expiry=True)
add('Sunscreen SPF 50 100ml', 'beauty-care', 1490, None, 700, 'Zest', 'Skincare', dosage='Cream', desc='Light, non-greasy.', stock=2, barcode=ean(890300000002), expiry=True)
add('Hair Oil 250ml', 'beauty-care', 590, None, 280, 'Moonloom', 'Skincare', desc='Herbal hair oil.', variants='oil')
# Grocery
add('Extra Virgin Olive Oil', 'grocery', 1890, 2190, 1100, 'Moonloom', 'Food', desc='Cold pressed.', variants='olive', expiry=True)
add('Premium Dates 1kg', 'grocery', 1450, None, 900, 'Moonloom', 'Food', desc='Soft Ajwa dates.', stock=50, featured='yes', expiry=True)
# Edge cases for demos: Urdu name, very long text, many variants, stock held only in warehouses / only at one branch, huge price
add('Honey Herbal Tea | شہد والی ہربل چائے', 'grocery', 650, 750, 380, 'Moonloom', 'Food', desc='Urdu and English in one name: shows the shop handles both scripts. Chai لازمی ہے!', stock=26, barcode=ean(890500000001))
add('Heritage Handloom Shawl, Hand-Woven Pure Wool With Natural Dyes, Limited Festival Collection 2026', 'fashion', 12900, 15900, 7000, 'Urban Thread', 'Clothing', 'Cotton',
    desc='A deliberately long name and description to test wrapping on cards, carts, receipts and the till. ' * 4, stock=6)
add('Everyday Sneakers', 'fashion', 5490, 6490, 3000, 'Urban Thread', 'Clothing', 'Plastic', desc='Five sizes and two colours: ten variants.', variants='sneaker')
add('Bulk Rice 25kg Sack', 'grocery', 8900, None, 7200, 'Moonloom', 'Food', desc='Held only in the warehouses: no branch has any, so a branch has to request it.', stock=0, wc=200, wn=80, expiry=True)
add('Gulberg Exclusive Gift Hamper', 'home-kitchen', 4490, None, 2600, 'Hearth', 'Kitchen', desc='Only the Gulberg branch stocks this.', stock=8, only=GB)
add('Smart Home Hub Pro', 'electronics', 189999, 219999, 150000, 'Volt', 'Gadget', 'Plastic', desc='A large price, to test totals, discount limits and receipts with big numbers.', stock=3)
# Hidden + clearance
add('Last Season Scarf', 'winter-clearance', 590, 1190, 250, 'Urban Thread', 'Clothing', 'Cotton', desc='Hidden category: only the admin sees it.', stock=12)
add('Old Model Kettle', 'home-kitchen', 1990, 2990, 900, 'Hearth', 'Kitchen', 'Steel', desc='Hidden product (inactive).', stock=5, active='no')
# Coming soon (upcoming)
add('Volt Smart Watch 2', 'electronics', 24999, None, 15000, 'Volt', 'Gadget', 'Plastic', desc='Launching soon, price shown.', stock=0, up=('yes', '2027-01-15 10:00', 'no', 'yes'))
add('Kito Noise-Cancelling Headphones', 'electronics', None, None, None, 'Kito', 'Gadget', 'Plastic', desc='Price to be announced at launch.', stock=0, up=('yes', '2027-02-01', 'yes', 'yes'))
add('Zest Winter Skincare Kit', 'beauty-care', 3990, None, None, 'Zest', 'Skincare', desc='Date to be announced.', stock=0, up=('yes', '', 'no', 'yes'))
add('Secret Edition Gift Box', 'home-kitchen', 5990, None, None, 'Moonloom', 'Food', desc='Not shown in the shop until launch.', stock=0, up=('yes', '2027-03-01', 'no', 'no'))

def split(n):  # Gulberg gets about half, DHA 30%, Johar Town the rest
    if n is None: return (None, None, None)
    g = (n * 5 + 9) // 10; d = (n * 3 + 9) // 10
    return (g, d, max(0, n - g - d))
# FBR sales tax per category (sample values: confirm HS codes and rates with your accountant before going live)
TAX = {'pharmacy': ('3004.9099', 'Exempt', 'Exempt goods'), 'fashion': ('6109.1000', '18%', 'Goods at standard rate (default)'),
       'electronics': ('8517.1300', '18%', 'Goods at standard rate (default)'), 'home-kitchen': ('7323.9300', '18%', 'Goods at standard rate (default)'),
       'beauty-care': ('3304.9900', '18%', 'Goods at standard rate (default)'), 'grocery': ('1509.2000', 'Exempt', 'Exempt goods'),
       'winter-clearance': ('6117.1000', '18%', 'Goods at standard rate (default)')}
prod_rows, var_rows = [], []
SZ = ['S', 'M', 'L', 'XL']
for i, p in enumerate(P):
    slug = slugify(p['name']); n = i + 1
    up = p.get('up', ('', '', '', ''))
    rowstock = p.get('stock') if 'variants' not in p else None
    prod_rows.append([p['name'], p['cat'], p['price'], p['compare'], p['cost'], p['desc'], img(slug), '', p.get('featured', 'no'), p.get('active', 'yes'), rowstock, p.get('barcode'), p.get('rx', ''),
                      p['brand'], p['typ'], p['material'], p['dosage'], *up, *((((rowstock, 0, 0) if p['only'] == GB else (0, rowstock, 0) if p['only'] == DB else (0, 0, rowstock)) if p.get('only') and rowstock else split(rowstock))), 'yes' if p.get('expiry') else '', p.get('wc', (rowstock or 0) * 2), p.get('wn', 0),
                      TAX[p['cat']][0], TAX[p['cat']][1], 'Numbers, pieces, units', TAX[p['cat']][2]])
    v = p.get('variants')
    if v == 'tee':
        for s in SZ[:3]:
            for c in ('White', 'Black', 'Blue'): var_rows.append([p['name'], s, c, f'TEE-{s}-{c[:2].upper()}', 0 if (s, c) == ('M', 'Blue') else 8 + n % 7, None, None, ean(890400000000 + len(var_rows))])
    elif v == 'jeans':
        for s in ('S', 'M', 'L', 'XL'): var_rows.append([p['name'], s, 'Blue', f'JEA-{s}', 4 + n % 5, 4490 if s == 'XL' else None, 2400 if s == 'XL' else None, ean(890400000000 + len(var_rows))])
    elif v == 'jacket':
        for s in ('M', 'L'): 
            for c in ('Black', 'Green'): var_rows.append([p['name'], s, c, f'JKT-{s}-{c[:2].upper()}', 2 if c == 'Green' else 6, None, None, ean(890400000000 + len(var_rows))])
    elif v == 'sneaker':
        for s in ('40', '41', '42', '43', '44'):
            for c in ('White', 'Black'): var_rows.append([p['name'], s, c, f'SNK-{s}-{c[:2].upper()}', 0 if (s, c) == ('44', 'White') else 3 + int(s) % 5, None, None, ean(890400000000 + len(var_rows))])
    elif v == 'bottle':
        for s, price, cost in (('500ml', None, None), ('1L', 2290, 1100)):
            for c in ('Black', 'Red'): var_rows.append([p['name'], s, c, f'BTL-{s}-{c[:2].upper()}', 15, price, cost, ean(890400000000 + len(var_rows))])
    elif v == 'oil':
        for s in ('250ml', '500ml'): var_rows.append([p['name'], s, '', f'OIL-{s}', 30, 990 if s == '500ml' else None, 460 if s == '500ml' else None, ean(890400000000 + len(var_rows))])
    elif v == 'olive':
        for s in ('500ml', '1L'): var_rows.append([p['name'], s, '', f'OLV-{s}', 18, 3390 if s == '1L' else None, 2000 if s == '1L' else None, ean(890400000000 + len(var_rows))])
heads = ['name', 'category', 'price', 'compare_at_price', 'cost_price', 'description', 'images', 'slug', 'featured', 'active', 'stock', 'barcode', 'rx_required',
         'filter:Brand', 'filter:Type', 'filter:Material', 'filter:Form', 'upcoming', 'launch_at', 'price_tba', 'show_before_launch', f'stock:{GB}', f'stock:{DB}', f'stock:{JB}', 'has_expiry', f'stock:{WC}', f'stock:{WN}', 'hs_code', 'tax_rate', 'fbr_unit', 'sale_type']
ws = sheet('Products', heads, prod_rows, {'name': 34, 'description': 44, 'images': 40, 'category': 16})
dv = DataValidation(type='list', formula1='"yes,no"', allow_blank=True); ws.add_data_validation(dv); dv.add('I2:J300'); dv.add('M2:M300')
var_rows = [r + list(split(r[4])) + [r[4] * 2, r[4] // 2] for r in var_rows]
sheet('Variants', ['product', 'size', 'color', 'sku', 'stock', 'price', 'cost_price', 'barcode', f'stock:{GB}', f'stock:{DB}', f'stock:{JB}', f'stock:{WC}', f'stock:{WN}'], var_rows, {'product': 30, 'sku': 18, 'barcode': 16})
# ---------------- FBR (Pakistan digital invoicing): needs the FBR add-on ----------------
sheet('FBR', ['Key', 'Value', 'Notes'], [
 ('business_name', 'Moonloom Mart (Pvt) Ltd', 'As registered with FBR. Sample business: replace with yours.'),
 ('ntn', '1234567', 'Sample NTN (7 digits) or CNIC (13 digits). Use your own.'),
 ('strn', '', 'Optional'),
 ('province', 'PUNJAB', 'Upper case, as FBR lists it'),
 ('address', '21 Mall Road, Gulberg III, Lahore', ''),
 ('hs_code', '6109.1000', 'Used for any product without its own HS code'),
 ('unit', 'Numbers, pieces, units', 'Default unit of measure'),
 ('sale_type', 'Goods at standard rate (default)', 'Default sale type'),
 ('tax_rate', '18%', 'Default sales tax rate'),
], {'Key': 18, 'Value': 40, 'Notes': 60})
sheet('FBROutlets', ['branch', 'pos_id'], [(GB, '900001'), (DB, '900002'), (JB, '900003')], {'branch': 24})
# ---------------- Branches, people, promotions, coupons ----------------
sheet('Branches', ['name', 'address', 'city', 'phone', 'email', 'hours', 'lat', 'lng', 'delivers', 'pickup', 'radius_km', 'delivery_fee', 'active'], [
 (GB, '21 Mall Road, Gulberg III', 'Lahore', '042 111 222 333', 'gulberg@moonloom-mart.example', 'Daily, 9am-10pm', 31.5139, 74.3436, 'yes', 'yes', 12, 150, 'yes'),
 (DB, '5 Y Block, DHA Phase 3', 'Lahore', '042 111 222 444', 'dha@moonloom-mart.example', 'Daily, 10am-11pm', 31.4697, 74.4088, 'yes', 'yes', 15, 200, 'yes'),
 (JB, '8 Main Boulevard, Johar Town', 'Lahore', '042 111 222 555', 'johar@moonloom-mart.example', 'Mon-Sat, 10am-8pm', 31.4697, 74.2728, 'no', 'yes', None, None, 'yes'),
], {'name': 20, 'address': 30})
sheet('Cashiers', ['name', 'email', 'password', 'phone', 'branch', 'max_discount_pct', 'can_refund'], [
 ('Ayesha Malik', 'cashier1@moonloom-mart.example', 'Cashier@123', '0300 1111111', GB, 10, 'yes'),
 ('Bilal Ahmed', 'cashier2@moonloom-mart.example', 'Cashier@123', '0300 2222222', GB, 5, 'no'),
 ('Sana Iqbal', 'cashier3@moonloom-mart.example', 'Cashier@123', '0300 3333333', DB, 10, 'yes'),
 ('Hamza Raza', 'cashier4@moonloom-mart.example', 'Cashier@123', '0300 4444444', DB, 0, 'no'),
 ('Maryam Tariq', 'cashier5@moonloom-mart.example', 'Cashier@123', '0300 5555555', JB, 15, 'yes'),
 ('Usman Ali', 'cashier6@moonloom-mart.example', 'Cashier@123', '0300 6666666', JB, 0, 'no'),
], {'name': 18, 'email': 34, 'password': 16, 'branch': 18})
sheet('BranchStaff', ['name', 'email', 'password', 'phone', 'branch'], [
 ('Gulberg Manager', 'manager.gulberg@moonloom-mart.example', 'Manager@123', '0301 1000001', GB),
 ('DHA Manager', 'manager.dha@moonloom-mart.example', 'Manager@123', '0301 1000002', DB),
 ('Johar Town Manager', 'manager.johar@moonloom-mart.example', 'Manager@123', '0301 1000003', JB),
], {'email': 38, 'branch': 18})
sheet('Pharmacists', ['name', 'email', 'password', 'phone', 'license_no'], [
 ('Dr. Farah Siddiqui', 'pharmacist1@moonloom-mart.example', 'Pharma@123', '0302 2000001', 'PMDC-PH-1001'),
 ('Dr. Omar Sheikh', 'pharmacist2@moonloom-mart.example', 'Pharma@123', '0302 2000002', 'PMDC-PH-1002'),
], {'email': 36})
# items: "Product" | "Product | Size | Colour" , several separated by ;  and "x2" for quantity
sheet('Promotions', ['name', 'kind', 'type', 'value', 'items', 'code', 'min_order', 'usage_limit', 'starts_at', 'ends_at', 'badge', 'description', 'active'], [
 ('Cotton Tee 10% off', 'product', 'percent', 10, 'Classic Cotton Tee', '', None, None, '', '', 'Save 10%', 'Every size and colour', 'yes'),
 ('Black tee, size M', 'variant', 'amount', 150, 'Classic Cotton Tee | M | Black', '', None, None, '', '', 'Rs. 150 off', 'Just this size and colour', 'yes'),
 ('Bottle + tote bundle', 'bundle', 'fixed', 2400, 'Steel Water Bottle | 500ml | Black; Canvas Tote Bag', '', None, None, '', '', 'Bundle', 'Both for one price', 'yes'),
 ('Two dates, one price', 'bundle', 'percent', 15, 'Premium Dates 1kg x2', '', None, None, '', '', '2 for 15% off', 'Buy two boxes', 'yes'),
 ('Big basket', 'order', 'percent', 5, '', '', 5000, None, '', '', 'Big basket', '5% off orders over Rs. 5,000', 'yes'),
 ('Winter sale (scheduled)', 'product', 'percent', 20, 'Winter Puffer Jacket', '', None, None, '2026-12-01', '2027-01-15', 'Winter sale', 'Starts 1 December', 'yes'),
 ('Ramadan sale (ended)', 'product', 'percent', 25, 'Premium Dates 1kg', '', None, None, '2026-02-15', '2026-03-20', 'Ramadan', 'Finished: shows only in the admin', 'yes'),
 ('Flash sale (switched off)', 'product', 'percent', 30, 'Volt Wireless Earbuds', '', None, 100, '', '', 'Flash', 'Switched off until you need it', 'no'),
], {'name': 28, 'items': 50, 'description': 30})
sheet('Coupons', ['code', 'name', 'type', 'value', 'min_order', 'usage_limit', 'starts_at', 'ends_at', 'active', 'description'], [
 ('WELCOME10', 'Welcome 10%', 'percent', 10, None, 500, '', '2027-12-31', 'yes', '10% off the first order'),
 ('FLAT200', 'Rs. 200 off', 'amount', 200, 3000, None, '', '', 'yes', 'Rs. 200 off orders over Rs. 3,000'),
 ('ONCE500', 'One-time Rs. 500', 'amount', 500, 4000, 1, '', '', 'yes', 'Works once, for one order'),
 ('RAMADAN15', 'Ramadan 15% (ended)', 'percent', 15, None, None, '2026-02-15', '2026-03-20', 'yes', 'Past its end date: the shop should refuse it'),
 ('EID25', 'Eid 25%', 'percent', 25, 2000, 50, '2027-03-01', '2027-03-31', 'no', 'Switched on closer to the date'),
], {'code': 14, 'name': 22, 'description': 36})
sheet('Warehouses', ['name', 'address', 'city', 'phone', 'central', 'active'], [
 (WC, 'Ring Road, Plot 12', 'Lahore', '042 3000001', 'yes', 'yes'),
 (WN, 'Industrial Estate', 'Islamabad', '051 3000002', 'no', 'yes'),
], {'name': 22, 'address': 26})
sheet('WarehouseStaff', ['name', 'email', 'password', 'phone', 'warehouse'], [
 ('Central Storekeeper', 'store.central@moonloom-mart.example', 'Store@123', '0303 3000001', WC),
 ('North Storekeeper', 'store.north@moonloom-mart.example', 'Store@123', '0303 3000002', WN),
], {'email': 38, 'warehouse': 20})
# the lowest a place may fall before it should ask for more, and how many it wants after a refill
sheet('StockLevels', ['location', 'product', 'size', 'color', 'min', 'target'], [
 (GB, 'Premium Dates 1kg', '', '', 10, 40),
 (DB, 'Premium Dates 1kg', '', '', 10, 40),
 (JB, 'Premium Dates 1kg', '', '', 5, 20),
 (WC, 'Premium Dates 1kg', '', '', 30, 120),
 (GB, 'Cetirizine 10mg Tablets', '', '', 40, 150),
 (DB, 'Cetirizine 10mg Tablets', '', '', 60, 150),
 (JB, 'Cetirizine 10mg Tablets', '', '', 20, 60),
 (WC, 'Cetirizine 10mg Tablets', '', '', 100, 400),
 (GB, 'Cough Syrup 100ml', '', '', 15, 60),
 (DB, 'Volt Wireless Earbuds', '', '', 5, 15),
 (GB, 'Kito Power Bank 20000', '', '', 5, 20),
 (WC, 'Bulk Rice 25kg Sack', '', '', 50, 250),
 (WN, 'Bulk Rice 25kg Sack', '', '', 40, 100),
 (GB, 'Bulk Rice 25kg Sack', '', '', 10, 30),
 (WC, 'Hydrating Face Cream 50ml', '', '', 20, 100),
 (GB, 'Everyday Sneakers', '42', 'Black', 3, 8),
], {'location': 22, 'product': 30})
# who signs in where and what they see (the importer ignores this sheet; it is for the person giving the demo)
M = '@moonloom-mart.example'
sheet('Demo logins', ['role', 'name', 'email', 'password', 'sign in at', 'what they see'], [
 ('Owner / admin', 'the admin you set up', 'your admin email', 'your admin password', '/admin', 'Everything: catalogue, orders, reports, stock for all places, approvals for write-offs'),
 ('Branch manager', 'Gulberg Manager', 'manager.gulberg' + M, 'Manager@123', '/branch', 'Gulberg orders to confirm, ship or hand over, and Gulberg stock (request, receive, write off)'),
 ('Branch manager', 'DHA Manager', 'manager.dha' + M, 'Manager@123', '/branch', 'DHA orders and stock; a branch with delivery and pickup'),
 ('Branch manager', 'Johar Town Manager', 'manager.johar' + M, 'Manager@123', '/branch', 'A pickup-only branch: no delivery orders, its own stock'),
 ('Cashier', 'Ayesha Malik', 'cashier1' + M, 'Cashier@123', '/pos', 'Gulberg till; up to 10% discount; can refund'),
 ('Cashier', 'Bilal Ahmed', 'cashier2' + M, 'Cashier@123', '/pos', 'Gulberg till; up to 5% discount; cannot refund'),
 ('Cashier', 'Sana Iqbal', 'cashier3' + M, 'Cashier@123', '/pos', 'DHA till; 10% discount; can refund'),
 ('Cashier', 'Hamza Raza', 'cashier4' + M, 'Cashier@123', '/pos', 'DHA till; no discounts, no refunds'),
 ('Cashier', 'Maryam Tariq', 'cashier5' + M, 'Cashier@123', '/pos', 'Johar Town till; 15% discount; can refund'),
 ('Cashier', 'Usman Ali', 'cashier6' + M, 'Cashier@123', '/pos', 'Johar Town till; no discounts, no refunds'),
 ('Pharmacist', 'Dr. Farah Siddiqui', 'pharmacist1' + M, 'Pharma@123', '/pharmacist', 'Prescription queue: approve or reject; register of decisions'),
 ('Pharmacist', 'Dr. Omar Sheikh', 'pharmacist2' + M, 'Pharma@123', '/pharmacist', 'The same queue, a second reviewer'),
 ('Warehouse manager', 'Central Storekeeper', 'store.central' + M, 'Store@123', '/warehouse', 'Central Warehouse stock, branch requests to approve and send, expiry batches, write-offs'),
 ('Warehouse manager', 'North Storekeeper', 'store.north' + M, 'Store@123', '/warehouse', 'North Warehouse stock and its requests'),
 ('Customer (after demo-activity.mjs)', 'Sara Khan', 'sara.khan@moonloom-demo.example', 'Customer@123', '/account', 'Regular shopper: orders in every status, saved address, a prescription order'),
 ('Customer (after demo-activity.mjs)', 'Ali Raza', 'ali.raza@moonloom-demo.example', 'Customer@123', '/account', 'A delivered order with return requests (one approved, one refused)'),
 ('Customer (after demo-activity.mjs)', 'Hina Farooq', 'hina.farooq@moonloom-demo.example', 'Customer@123', '/account', 'Branch pickup order and a coupon order'),
 ('Guest (after demo-activity.mjs)', 'Imran (no account)', 'imran.guest@moonloom-demo.example', '(none)', '/track', 'Track the order with its number and phone 0300 5550101'),
], {'role': 30, 'name': 22, 'email': 40, 'password': 20, 'sign in at': 14, 'what they see': 90})
wb.save('web/public/full-store.xlsx')
print(len(prod_rows), 'products,', len(var_rows), 'variant rows')
