import { cat, grid, item } from './helpers.mjs';

export default {
  id: 'general',
  label: 'General store',
  presets: ['general'],
  categories: [
    cat(
      'Household',
      item('Steel Water Bottle', 1600, { opts: grid(['1L'], ['Red', 'Blue']) }),
      item('Canvas Tote Bag', 750),
      item('Storage Box Set', 2200),
      item('LED Desk Lamp', 2800),
      item('Cleaning Cloth Pack', 450, { stock: 60 }),
    ),
    cat(
      'Clothing',
      item('Classic Cotton Tee', 1500, { opts: grid(['S', 'M', 'L'], ['White', 'Black']) }),
      item('Slim Denim Jeans', 3900, { opts: grid(['30', '32', '34'], ['Blue']) }),
      item('Everyday Sneakers', 5200, { opts: grid(['41', '42', '43'], ['Black']) }),
      item('Winter Jacket', 6900, { opts: grid(['M', 'L'], ['Navy', 'Olive']) }),
    ),
    cat(
      'Gadgets',
      item('Wireless Earbuds', 5200),
      item('Power Bank 10000mAh', 3600),
      item('USB-C Cable', 800, { stock: 70 }),
      item('Smart Watch', 9800, { opts: grid(['Standard'], ['Black', 'Silver']) }),
    ),
    cat(
      'Food and gifts',
      item('Premium Dates 1kg', 1400, { expiry: true }),
      item('Honey Herbal Tea', 650, { expiry: true }),
      item('Gift Hamper', 4800),
      item('Dry Fruit Box', 3600, { expiry: true }),
    ),
  ],
  filter: { label: 'Material', values: ['Cotton', 'Steel', 'Plastic', 'Leather'] },
  promos: ['Welcome offer', 'Weekend sale', 'Bundle and save'],
};
