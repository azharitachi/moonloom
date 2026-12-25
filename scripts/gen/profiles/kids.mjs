import { cat, grid, item } from './helpers.mjs';

export default {
  id: 'kids',
  label: 'Kids and toys',
  presets: ['kids'],
  categories: [
    cat(
      'Toys',
      item('Building Blocks 120 pcs', 2800, { opts: grid(['3+', '5+'], ['Mixed']) }),
      item('Remote Control Car', 4600, { opts: grid(['5+'], ['Red', 'Blue']) }),
      item('Soft Teddy Bear', 1900, { opts: grid(['0+'], ['Brown', 'White']) }),
      item('Wooden Puzzle', 1300),
      item('Doll House Set', 5400),
    ),
    cat(
      'Clothes',
      item('Cotton Romper', 1400, { opts: grid(['0-6m', '6-12m'], ['White', 'Yellow']) }),
      item('Printed Tee', 900, { opts: grid(['2-4y', '4-6y'], ['Blue', 'Red']) }),
      item('Kids Hoodie', 2100, { opts: grid(['4-6y', '6-8y'], ['Grey']) }),
      item('School Shoes', 2800, { opts: grid(['30', '32'], ['Black']) }),
    ),
    cat(
      'Books and learning',
      item('Alphabet Picture Book', 650),
      item('Urdu Qaida Set', 500),
      item('Colouring Book', 350, { stock: 60 }),
      item('Maths Flash Cards', 600),
      item('Story Collection', 1200),
    ),
    cat(
      'Baby care',
      item('Baby Wipes 80 pcs', 450, { stock: 90, expiry: true }),
      item('Feeding Bottle', 800, { opts: grid(['150ml', '250ml'], ['Clear']) }),
      item('Diaper Pack', 1900, {
        opts: grid(['Small', 'Medium', 'Large'], ['Standard']),
        expiry: true,
      }),
      item('Baby Blanket', 1700),
    ),
  ],
  filter: { label: 'Age group', values: ['0-2 years', '3-5 years', '6-8 years', '9+ years'] },
  promos: ['Back to school', 'Toy box', 'New baby'],
};
