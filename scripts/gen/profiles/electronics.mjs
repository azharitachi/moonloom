import { cat, grid, item } from './helpers.mjs';

export default {
  id: 'electronics',
  label: 'Electronics',
  presets: ['electronics'],
  categories: [
    cat(
      'Phones',
      item('Nova X5 Smartphone', 62000, {
        opts: grid(['128GB', '256GB'], ['Black', 'Blue']),
        stock: 12,
      }),
      item('Nova Lite 4G', 28500, { opts: grid(['64GB', '128GB'], ['Black']), stock: 15 }),
      item('Pixel Edge 8', 97000, { opts: grid(['256GB'], ['Silver', 'Black']), stock: 6 }),
      item('Basic Phone K2', 4500, { stock: 40 }),
    ),
    cat(
      'Audio',
      item('Volt Wireless Earbuds', 5900, { opts: grid(['Standard'], ['White', 'Black']) }),
      item('Bass Bluetooth Speaker', 7800, { opts: grid(['Standard'], ['Black', 'Red']) }),
      item('Studio Headphones', 14500),
      item('Neckband Earphones', 2400),
      item('Soundbar 2.1', 21000, { stock: 8 }),
    ),
    cat(
      'Power and cables',
      item('Kito Power Bank 20000mAh', 6200),
      item('USB-C Cable 2m', 900, { stock: 80 }),
      item('65W Fast Charger', 3400),
      item('Wireless Charging Pad', 2800),
      item('Car Charger Dual USB', 1100),
    ),
    cat(
      'Computing',
      item('Slim Laptop 14"', 135000, {
        opts: grid(['8GB/256GB', '16GB/512GB'], ['Grey']),
        stock: 5,
      }),
      item('Wireless Mouse', 1500),
      item('Mechanical Keyboard', 8900, { opts: grid(['Standard'], ['Black', 'White']) }),
      item('Laptop Stand', 3200),
      item('1TB Portable SSD', 17500, { stock: 9 }),
    ),
  ],
  filter: { label: 'Brand', values: ['Nova', 'Volt', 'Kito', 'Pixel'] },
  promos: ['Gadget week', 'Accessory bundle', 'Student deal'],
};
