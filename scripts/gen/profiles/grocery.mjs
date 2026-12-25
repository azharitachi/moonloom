import { cat, grid, item, only } from './helpers.mjs';

export default {
  id: 'grocery',
  label: 'Grocery and food',
  presets: ['grocery'],
  categories: [
    cat(
      'Fruit and vegetables',
      item('Fresh Apples', 420, { opts: only(['1kg', '2kg']), stock: 60, expiry: true }),
      item('Bananas', 220, { opts: only(['Dozen']), stock: 60, expiry: true }),
      item('Tomatoes', 160, { opts: only(['1kg']), stock: 50, expiry: true }),
      item('Onions', 140, { opts: only(['1kg', '3kg']), stock: 80 }),
      item('Potatoes', 110, { opts: only(['1kg', '3kg']), stock: 80 }),
    ),
    cat(
      'Dairy and eggs',
      item('Fresh Milk', 290, { opts: only(['1L', '2L']), stock: 50, expiry: true }),
      item('Eggs', 380, { opts: only(['Dozen', 'Half dozen']), stock: 40, expiry: true }),
      item('Yogurt', 220, { opts: only(['500g', '1kg']), stock: 40, expiry: true }),
      item('Cheese Slices', 560, { expiry: true }),
      item('Butter', 480, { opts: only(['200g']), expiry: true }),
    ),
    cat(
      'Pantry',
      item('Basmati Rice', 780, { opts: grid(['1kg', '5kg'], ['Standard']), stock: 60 }),
      item('Cooking Oil', 720, { opts: only(['1L', '3L']) }),
      item('Atta Flour', 1650, { opts: only(['10kg']) }),
      item('Red Lentils', 340, { opts: only(['1kg']) }),
      item('Premium Dates', 1400, { opts: only(['500g', '1kg']), expiry: true }),
    ),
    cat(
      'Drinks and snacks',
      item('Black Tea', 650, { opts: only(['190g', '450g']) }),
      item('Honey', 1200, { opts: only(['250g', '500g']) }),
      item('Instant Coffee', 880),
      item('Mixed Nimko', 320),
      item('Digestive Biscuits', 190, { stock: 80 }),
    ),
  ],
  filter: { label: 'Dietary', values: ['Organic', 'Halal', 'Gluten free', 'Sugar free'] },
  promos: ['Weekly basket', 'Ramadan pantry', 'Fresh deals'],
};
