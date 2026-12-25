"""Builds web/public/sample-store.xlsx - a complete example store ("Voltix", electronics).
Run:  python3 scripts/make-sample-xlsx.py
Edit the data below (or the workbook itself) to set up your own store."""
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

HEAD = PatternFill('solid', fgColor='1F2A44'); HEAD_FONT = Font(bold=True, color='FFFFFF')
NOTE = PatternFill('solid', fgColor='FFF4D6')
wb = Workbook()

def sheet(name, headers, rows, widths=None, notes=None, first=False):
    ws = wb.active if first else wb.create_sheet()
    ws.title = name
    ws.append(headers)
    for c in ws[1]:
        c.fill = HEAD; c.font = HEAD_FONT; c.alignment = Alignment(vertical='center')
    for r in rows: ws.append(r)
    ws.freeze_panes = 'A2'
    for i, h in enumerate(headers, 1):
        w = (widths or {}).get(h) or max(12, min(48, len(str(h)) + 4, 60))
        ws.column_dimensions[get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=2):
        for c in row: c.alignment = Alignment(vertical='top', wrap_text=True)
    return ws

# ---------------- Read me ----------------
ws = wb.active; ws.title = 'Read me'
lines = [
 ('Voltix sample store - how this file works', True),
 ('Upload it in the admin panel: Admin > Import. Use "Check file" first - nothing is changed until you press Import.', False),
 ('', False),
 ('Sheets (all optional; use only the ones you need)', True),
 ('Store      - shop name, colours, template, shipping, contact info. One setting per row (Key | Value). Blank value = keep current.', False),
 ('HomeRows   - the rows shown on the home page, top to bottom. type: categories | rail | perks. For rail, source: newest | sale | recommended | category:<slug>.', False),
 ('Categories - name*, slug, image_url, sort_order, active (yes/no).', False),
 ('Filters    - the extra filters shoppers see (max 10 in total including the 4 built-in ones). label*, display (chips | list | swatches), values (comma separated; colours as Name:#hex), collapsed, active.', False),
 ('              Use the label "Colour" or "Storage" (your option names) to add colour swatches / sizes to the built-in filters.', False),
 ('Products   - name*, category* (name or slug from Categories), price*, compare_at_price, cost_price (your purchase price, admin only - blank keeps the saved one), description, images (URLs separated by commas or new lines, first = main photo), slug, featured, active, stock.', False),
 ('              Coming soon: upcoming (yes/no), launch_at (2026-12-01 or 2026-12-01 18:00, UTC; blank = date to be announced), price_tba (yes = price not announced: price may stay blank and is hidden in the shop), show_before_launch (no = keep it hidden until launch). These four columns are optional.', False),
 ('              Add one column per filter named  filter:<Filter label>  (e.g. filter:Brand) and put the values in it, comma separated.', False),
 ('              "stock" is used only for products that have no rows in the Variants sheet (a single option product).', False),
 ('Variants   - one row per option combination: product* (name or slug), size, color, sku, stock*, price (optional: its own price, blank = the product price), cost_price (optional: its own purchase price, blank = the product purchase price). size / color may be blank. "size" = option 1 and "color" = option 2 (renamed in Store: option1_label / option2_label).', False),
 ('', False),
 ('Tips', True),
 ('* = required. Re-importing the same file updates products by slug (name) - it will not create duplicates.', False),
 ('Prices are whole numbers (no decimals). You may write 3,200 or Rs. 3200 - symbols are ignored.', False),
 ('Import mode "Add & update" keeps everything else. "Replace catalogue" first removes all products, categories (and custom filters if the Filters sheet is present) - orders are kept.', False),
 ('Images must be web links (https://...). Upload photos in Admin > Products or host them anywhere, then paste the links.', False),
]
for i, (t, bold) in enumerate(lines, 1):
    c = ws.cell(row=i, column=1, value=t); c.font = Font(bold=bold, size=14 if i == 1 else 11); c.alignment = Alignment(wrap_text=True, vertical='top')
ws.column_dimensions['A'].width = 140

# ---------------- Store ----------------
store = [
 ('template', 'electronics', 'Starting look: fashion, electronics, beauty, luxury, home, kids, sports, grocery, general'),
 ('store_name', 'Voltix', 'Shown in header, title and emails'),
 ('tagline', 'Electronics & Gadgets', ''),
 ('mark', '⚡', 'Small symbol used when there is no logo'),
 ('logo_url', '', 'Optional https link to a logo image'),
 ('primary', '#0b4f8a', 'Main colour (hex). Blank = template colour'),
 ('accent', '#f59e0b', 'Sale tags and highlights'),
 ('font', 'inter', 'system, serif, rounded, tech, inter, poppins, dmsans, montserrat, playfair, lora, spacegrotesk, nunito, oswald'),
 ('announcement', 'Official warranty on every product · Free delivery over {freeShipping}', '{freeShipping} becomes the amount below'),
 ('hero_kicker', 'New arrivals', ''),
 ('hero_title', 'Upgrade your everyday tech.', ''),
 ('hero_text', 'Phones, laptops, audio and smart gear with official warranty and fast delivery.', ''),
 ('hero_button_text', 'Shop new in', ''),
 ('hero_button_link', '/shop?sort=newest', ''),
 ('listing_style', 'list', 'grid | list | magazine | masonry | showcase | compact'),
 ('filter_position', 'side', 'side | top'),
 ('option1_label', 'Storage', 'Name of the first product option (size slot)'),
 ('option2_label', 'Colour', 'Name of the second product option (colour slot)'),
 ('currency_symbol', 'Rs.', ''),
 ('search_placeholder', 'Phones, laptops, earbuds…', ''),
 ('shipping_fee', 300, 'Delivery fee, whole number'),
 ('free_shipping_over', 15000, '0 = never free'),
 ('whatsapp', '923001234567', 'Digits only, with country code. Blank = no WhatsApp button'),
 ('email', 'hello@voltix.example', 'Footer & Contact page'),
 ('phone', '+92 300 1234567', ''),
 ('address', '12 Tech Plaza, Main Boulevard, Lahore', ''),
 ('hours', 'Mon-Sat, 10am-8pm', ''),
 ('footer_about', 'Genuine gadgets, honest prices and a warranty you can rely on.', ''),
]
sheet('Store', ['Key', 'Value', 'Notes'], store, {'Key': 22, 'Value': 52, 'Notes': 70})

# ---------------- HomeRows ----------------
sheet('HomeRows', ['type', 'title', 'source'], [
 ('categories', '', ''), ('rail', 'New arrivals', 'newest'), ('perks', '', ''),
 ('rail', 'Deals', 'sale'), ('rail', 'Phones', 'category:phones'), ('rail', 'Our picks', 'recommended'),
], {'type': 16, 'title': 28, 'source': 26})

# ---------------- Categories ----------------
cats = [('Phones', 'phones', 'https://picsum.photos/seed/volt-phones/600/600', 1, 'yes'),
        ('Laptops', 'laptops', 'https://picsum.photos/seed/volt-laptops/600/600', 2, 'yes'),
        ('Audio', 'audio', 'https://picsum.photos/seed/volt-audio/600/600', 3, 'yes'),
        ('Wearables', 'wearables', 'https://picsum.photos/seed/volt-wear/600/600', 4, 'yes'),
        ('Smart Home', 'smart-home', 'https://picsum.photos/seed/volt-home/600/600', 5, 'yes'),
        ('Accessories', 'accessories', 'https://picsum.photos/seed/volt-acc/600/600', 6, 'yes')]
ws = sheet('Categories', ['name', 'slug', 'image_url', 'sort_order', 'active'], cats, {'name': 24, 'slug': 20, 'image_url': 50, 'sort_order': 12, 'active': 10})

# ---------------- Filters ----------------
sheet('Filters', ['label', 'display', 'values', 'collapsed', 'active'], [
 ('Brand', 'list', 'Voltix, Zenith, Orbit, Pulse, Nimbus, Kito', 'no', 'yes'),
 ('Connectivity', 'chips', 'Bluetooth, Wi-Fi, USB-C, 5G, NFC', 'no', 'yes'),
 ('Warranty', 'chips', '1 Year, 2 Years', 'yes', 'yes'),
 ('Colour', '', 'Black:#111111, White:#f5f5f5, Blue:#2563eb, Silver:#c0c0c0, Grey:#6b7280, Green:#16a34a, Red:#dc2626', '', ''),
 ('Storage', '', '64GB, 128GB, 256GB, 512GB, 1TB', '', ''),
], {'label': 18, 'display': 12, 'values': 90, 'collapsed': 12, 'active': 10})

# ---------------- Products + Variants ----------------
# (name, category, price, compare, description, brand, connectivity, warranty, featured)
P = [
 ('Nova X1 5G', 'phones', 89999, 99999, '6.7" AMOLED, 120Hz, triple camera and all-day battery.', 'Voltix', '5G, Wi-Fi, Bluetooth, NFC', '1 Year', 'yes'),
 ('Nova Lite', 'phones', 42999, None, '6.5" display, 50MP camera, fast charging.', 'Voltix', 'Wi-Fi, Bluetooth', '1 Year', 'no'),
 ('Zenith Z9 Pro', 'phones', 139999, 149999, 'Flagship performance with a pro-grade camera system.', 'Zenith', '5G, Wi-Fi, Bluetooth, NFC, USB-C', '2 Years', 'yes'),
 ('Orbit One', 'phones', 31999, 34999, 'Slim everyday phone with a bright 6.4" screen.', 'Orbit', 'Wi-Fi, Bluetooth', '1 Year', 'no'),
 ('Pulse Fold', 'phones', 219999, None, 'Foldable 7.6" display that opens like a book.', 'Pulse', '5G, Wi-Fi, Bluetooth, NFC', '2 Years', 'no'),
 ('Nimbus Air 14', 'laptops', 159999, 174999, '14" ultralight laptop, 12-hour battery, backlit keyboard.', 'Nimbus', 'Wi-Fi, Bluetooth, USB-C', '2 Years', 'yes'),
 ('Nimbus Pro 16', 'laptops', 289999, None, '16" creator laptop with a colour accurate display.', 'Nimbus', 'Wi-Fi, Bluetooth, USB-C', '2 Years', 'no'),
 ('Zenith Book S', 'laptops', 119999, 129999, '15.6" everyday laptop with fast SSD storage.', 'Zenith', 'Wi-Fi, Bluetooth, USB-C', '1 Year', 'no'),
 ('Voltix Studio 13', 'laptops', 199999, 214999, '13.3" touch laptop that folds into a tablet.', 'Voltix', 'Wi-Fi, Bluetooth, USB-C', '1 Year', 'no'),
 ('Pulse Buds 2', 'audio', 8999, 10999, 'True wireless earbuds with active noise cancelling.', 'Pulse', 'Bluetooth, USB-C', '1 Year', 'yes'),
 ('Orbit Over-Ear', 'audio', 15999, None, 'Wireless over-ear headphones, 40 hour battery.', 'Orbit', 'Bluetooth, USB-C', '1 Year', 'no'),
 ('Voltix Boom Mini', 'audio', 6499, 7999, 'Pocket Bluetooth speaker with deep bass, waterproof.', 'Voltix', 'Bluetooth, USB-C', '1 Year', 'no'),
 ('Zenith Soundbar 300', 'audio', 34999, 39999, '2.1 soundbar with wireless subwoofer.', 'Zenith', 'Bluetooth, Wi-Fi', '2 Years', 'no'),
 ('Kito Fit Band 7', 'wearables', 7999, 9499, 'Fitness band with heart rate, sleep and SpO2 tracking.', 'Kito', 'Bluetooth', '1 Year', 'no'),
 ('Pulse Watch GT', 'wearables', 24999, 27999, 'AMOLED smartwatch with GPS and 10-day battery.', 'Pulse', 'Bluetooth, Wi-Fi, NFC', '1 Year', 'yes'),
 ('Orbit Watch Kids', 'wearables', 9999, None, 'Kids watch with GPS tracking and calling.', 'Orbit', 'Bluetooth, Wi-Fi', '1 Year', 'no'),
 ('Kito Smart Plug (2 pack)', 'smart-home', 3499, 3999, 'Wi-Fi plugs with app and voice control.', 'Kito', 'Wi-Fi', '1 Year', 'no'),
 ('Nimbus Cam 360', 'smart-home', 8999, None, '2K indoor security camera with night vision.', 'Nimbus', 'Wi-Fi', '1 Year', 'no'),
 ('Voltix Hub', 'smart-home', 12999, 14999, 'Smart home hub that connects all your devices.', 'Voltix', 'Wi-Fi, Bluetooth', '2 Years', 'no'),
 ('Zenith 65W GaN Charger', 'accessories', 3999, 4999, 'Compact 65W fast charger for phone and laptop.', 'Zenith', 'USB-C', '1 Year', 'no'),
 ('Kito Power Bank 20000', 'accessories', 5499, None, '20,000 mAh power bank with fast charging.', 'Kito', 'USB-C', '1 Year', 'no'),
 ('Voltix USB-C Cable 2m', 'accessories', 1299, 1599, 'Braided 100W USB-C cable.', 'Voltix', 'USB-C', '1 Year', 'no'),
 ('Orbit Laptop Sleeve 14"', 'accessories', 2499, None, 'Padded water-resistant sleeve.', 'Orbit', '', '1 Year', 'no'),
 ('Pulse Wireless Mouse', 'accessories', 2999, 3499, 'Silent-click wireless mouse, 18 month battery.', 'Pulse', 'Bluetooth', '1 Year', 'no'),
]
prod_rows, var_rows = [], []
for i, (name, cat, price, compare, desc, brand, conn, warr, feat) in enumerate(P):
    slug = name.lower().replace('"', '').replace('(', '').replace(')', '')
    import re; slug = re.sub(r'[^a-z0-9]+', '-', slug).strip('-')
    imgs = f'https://picsum.photos/seed/{slug}-1/700/900, https://picsum.photos/seed/{slug}-2/700/900'
    single = cat in ('accessories', 'smart-home')
    prod_rows.append([name, cat, price, compare, round(price * 0.72), desc, imgs, '', feat, 'yes', 20 if single else None, brand, conn, warr, None, None, None, None])
    if cat == 'phones':
        for st in ('128GB', '256GB'):
            for col in ('Black', 'Blue'): var_rows.append([name, st, col, f'VX-{i+1}-{st[:3]}-{col[:2].upper()}', 6 + (i * 3) % 14, price + (8000 if st == '256GB' else 0), round((price + (8000 if st == '256GB' else 0)) * 0.72)])
    elif cat == 'laptops':
        for st in ('256GB', '512GB'):
            for col in ('Silver', 'Grey'): var_rows.append([name, st, col, f'VX-{i+1}-{st[:3]}-{col[:2].upper()}', 3 + (i * 2) % 9, price + (25000 if st == '512GB' else 0), round((price + (25000 if st == '512GB' else 0)) * 0.72)])
    elif cat in ('audio', 'wearables'):
        for col in ('Black', 'White', 'Green') if cat == 'wearables' else ('Black', 'White'):
            var_rows.append([name, '', col, f'VX-{i+1}-{col[:2].upper()}', 8 + (i * 5) % 20, None, None])
heads = ['name', 'category', 'price', 'compare_at_price', 'cost_price', 'description', 'images', 'slug', 'featured', 'active', 'stock', 'filter:Brand', 'filter:Connectivity', 'filter:Warranty', 'upcoming', 'launch_at', 'price_tba', 'show_before_launch']
sheet('Products', heads, prod_rows, {'name': 26, 'category': 14, 'price': 10, 'compare_at_price': 12, 'cost_price': 11, 'description': 50, 'images': 50, 'slug': 14, 'featured': 10, 'active': 9, 'stock': 8, 'filter:Brand': 14, 'filter:Connectivity': 30, 'filter:Warranty': 14, 'upcoming': 10, 'launch_at': 17, 'price_tba': 10, 'show_before_launch': 18})
sheet('Variants', ['product', 'size', 'color', 'sku', 'stock', 'price', 'cost_price'], var_rows, {'product': 26, 'size': 12, 'color': 12, 'sku': 18, 'stock': 8, 'price': 12, 'cost_price': 11})

# dropdowns for yes/no columns on Products
ws = wb['Products']
dv = DataValidation(type='list', formula1='"yes,no"', allow_blank=True); ws.add_data_validation(dv)
dv.add(f'I2:J{len(prod_rows)+200}')
ws = wb['Categories']; dv2 = DataValidation(type='list', formula1='"yes,no"', allow_blank=True); ws.add_data_validation(dv2); dv2.add('E2:E200')
wb.save('web/public/sample-store.xlsx')
print(len(prod_rows), 'products,', len(var_rows), 'variant rows')

# ---- blank template: same sheets and columns, no data (Store keeps its keys + notes) ----
from openpyxl import load_workbook
b = load_workbook('web/public/sample-store.xlsx')
for ws in b.worksheets:
    if ws.title == 'Read me':
        ws['A1'] = 'Blank store template - how this file works'
        continue
    if ws.title == 'Store':
        for r in range(2, ws.max_row + 1): ws.cell(row=r, column=2).value = None
        continue
    if ws.max_row > 1: ws.delete_rows(2, ws.max_row)
b.save('web/public/blank-template.xlsx')
print('blank template saved')
