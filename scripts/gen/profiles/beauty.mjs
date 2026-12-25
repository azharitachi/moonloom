import { cat, grid, item, only } from './helpers.mjs';

export default {
  id: 'beauty',
  label: 'Beauty and personal care',
  presets: ['beauty'],
  categories: [
    cat(
      'Skincare',
      item('Hydrating Face Cream', 1800, { opts: only(['50ml', '100ml']), expiry: true }),
      item('Vitamin C Serum', 2600, { opts: only(['30ml']), expiry: true }),
      item('Sunscreen SPF 50', 1500, { opts: only(['50ml', '100ml']), expiry: true }),
      item('Gentle Face Wash', 950, { opts: only(['100ml', '200ml']), expiry: true }),
      item('Night Repair Mask', 2200, { expiry: true }),
    ),
    cat(
      'Makeup',
      item('Matte Lipstick', 1200, {
        opts: grid(['Standard'], ['Rose', 'Nude', 'Berry', 'Brick']),
      }),
      item('Liquid Foundation', 2400, { opts: grid(['30ml'], ['Fair', 'Medium', 'Tan']) }),
      item('Kajal Pencil', 450),
      item('Mascara Volume', 1400),
      item('Compact Powder', 1300, { opts: grid(['Standard'], ['Fair', 'Medium']) }),
    ),
    cat(
      'Hair',
      item('Argan Hair Oil', 1100, { opts: only(['100ml', '250ml']), expiry: true }),
      item('Anti-dandruff Shampoo', 850, { opts: only(['200ml', '400ml']), expiry: true }),
      item('Keratin Mask', 2100),
      item('Hair Serum', 1250),
      item('Wide-tooth Comb', 300),
    ),
    cat(
      'Fragrance',
      item('Oud Perfume', 6500, { opts: only(['50ml', '100ml']) }),
      item('Body Mist', 1400, { opts: grid(['Standard'], ['Vanilla', 'Jasmine']) }),
      item('Roll-on Attar', 900),
      item('Scented Candle', 1600),
    ),
  ],
  filter: { label: 'Skin type', values: ['Dry', 'Oily', 'Combination', 'Sensitive'] },
  promos: ['Glow week', 'Skincare set', 'Salon pick'],
};
