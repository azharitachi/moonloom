import { cat, grid, item } from './helpers.mjs';

export default {
  id: 'home',
  label: 'Home and living',
  presets: ['home'],
  categories: [
    cat(
      'Living room',
      item('Three-seater Sofa', 89000, { opts: grid(['Standard'], ['Grey', 'Beige']), stock: 4 }),
      item('Coffee Table', 18500, { opts: grid(['Standard'], ['Walnut', 'White']) }),
      item('Floor Lamp', 7600),
      item('Wool Area Rug', 22000, { opts: grid(['5x7ft', '8x10ft'], ['Cream']) }),
      item('Cushion Cover Set', 2400, { opts: grid(['Standard'], ['Teal', 'Mustard']) }),
    ),
    cat(
      'Bedroom',
      item('Cotton Bedsheet Set', 5600, { opts: grid(['King', 'Queen'], ['White', 'Blue']) }),
      item('Memory Foam Pillow', 3200),
      item('Comforter', 9800, { opts: grid(['King', 'Queen'], ['Grey']) }),
      item('Bedside Table', 8600),
      item('Blackout Curtains', 6900, { opts: grid(['Standard'], ['Charcoal', 'Cream']) }),
    ),
    cat(
      'Kitchen and dining',
      item('Dinner Set 16 pcs', 8900),
      item('Non-stick Fry Pan 28cm', 2800),
      item('Glass Water Set', 2200),
      item('Cutlery Set 24 pcs', 3800),
      item('Pressure Cooker 7L', 6400),
    ),
    cat(
      'Decor',
      item('Wall Clock', 3200),
      item('Ceramic Vase', 2600, { opts: grid(['Small', 'Large'], ['White', 'Blue']) }),
      item('Framed Calligraphy', 4800),
      item('Table Plant Pot Set', 1900),
      item('Mirror Round 60cm', 7400),
    ),
  ],
  filter: { label: 'Material', values: ['Wood', 'Cotton', 'Ceramic', 'Steel'] },
  promos: ['Home refresh', 'Bedroom bundle', 'Dinner party'],
};
