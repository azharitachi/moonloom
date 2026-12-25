import { cat, grid, item } from './helpers.mjs';

export default {
  id: 'luxury',
  label: 'Jewellery and luxury',
  presets: ['luxury'],
  categories: [
    cat(
      'Rings',
      item('Solitaire Ring', 48000, { opts: grid(['6', '7', '8'], ['Gold', 'Silver']), stock: 6 }),
      item('Pearl Ring', 21000, { opts: grid(['6', '7', '8'], ['Gold']), stock: 6 }),
      item('Stackable Band', 9500, { opts: grid(['6', '7'], ['Rose Gold', 'Silver']) }),
      item('Emerald Cocktail Ring', 62000, { opts: grid(['7'], ['Gold']), stock: 3 }),
    ),
    cat(
      'Necklaces',
      item('Diamond Pendant', 56000, { opts: grid(['16in', '18in'], ['Gold']), stock: 4 }),
      item('Pearl Strand', 18500, { opts: grid(['18in'], ['White']) }),
      item('Layered Chain', 7200, { opts: grid(['Standard'], ['Gold', 'Silver']) }),
      item('Initial Necklace', 6400, { opts: grid(['Standard'], ['Gold', 'Rose Gold']) }),
    ),
    cat(
      'Earrings',
      item('Jhumka Earrings', 12500, { opts: grid(['Standard'], ['Gold']) }),
      item('Diamond Studs', 34000, { opts: grid(['Standard'], ['Gold', 'Silver']), stock: 5 }),
      item('Hoop Earrings', 5800, { opts: grid(['Small', 'Large'], ['Gold', 'Silver']) }),
      item('Pearl Drops', 8900),
    ),
    cat(
      'Watches',
      item('Classic Leather Watch', 24500, { opts: grid(['Standard'], ['Brown', 'Black']) }),
      item('Ladies Dress Watch', 19500, { opts: grid(['Standard'], ['Gold', 'Silver']) }),
      item('Automatic Chronograph', 78000, { stock: 3 }),
    ),
  ],
  filter: { label: 'Stone', values: ['Diamond', 'Pearl', 'Emerald', 'Ruby'] },
  promos: ['Wedding season', 'Gift a pair', 'Private sale'],
};
