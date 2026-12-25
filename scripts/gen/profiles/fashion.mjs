import { cat, grid, item } from './helpers.mjs';

const SIZES = ['S', 'M', 'L'];
export default {
  id: 'fashion',
  label: 'Fashion and clothing',
  presets: ['fashion'],
  categories: [
    cat(
      'Pajamas',
      item('Satin Pajama Set', 4200, { opts: grid(SIZES, ['Plum', 'Black']) }),
      item('Cotton Pajama Set', 2900, { opts: grid(SIZES, ['Navy', 'Grey']) }),
      item('Printed Night Suit', 3300, { opts: grid(SIZES, ['Floral']) }),
      item('Short Sleep Set', 2400, { opts: grid(SIZES, ['Peach', 'Mint']) }),
      item('Kids Pajama Set', 1900, { opts: grid(['4-6y', '6-8y'], ['Blue']) }),
    ),
    cat(
      'Loungewear',
      item('Fleece Lounge Hoodie', 3800, { opts: grid(SIZES, ['Charcoal', 'Cream']) }),
      item('Jogger Pants', 2600, { opts: grid(SIZES, ['Black', 'Olive']) }),
      item('Cotton Tee', 1500, { opts: grid(SIZES, ['White', 'Black']) }),
      item('Lounge Shorts', 1700, { opts: grid(SIZES, ['Grey']) }),
      item('Oversized Sweatshirt', 3400, { opts: grid(SIZES, ['Sand', 'Navy']) }),
    ),
    cat(
      'Robes',
      item('Silk Robe', 5600, { opts: grid(['M', 'L'], ['Wine', 'Ivory']) }),
      item('Cotton Bath Robe', 4600, { opts: grid(['M', 'L'], ['White']) }),
      item('Kimono Robe', 4900, { opts: grid(['M', 'L'], ['Rose']) }),
      item('Waffle Robe', 4300, { opts: grid(['M', 'L'], ['Grey']) }),
    ),
    cat(
      'Accessories',
      item('Satin Sleep Mask', 700),
      item('Silk Scrunchie Set', 600),
      item('Fluffy Slippers', 1600, { opts: grid(['38', '40', '42'], ['Pink', 'Grey']) }),
      item('Sleep Socks', 500, { opts: grid(['Free'], ['Cream']) }),
    ),
  ],
  filter: { label: 'Fabric', values: ['Cotton', 'Satin', 'Fleece', 'Silk'] },
  promos: ['Sleep-in sale', 'Pajama bundle', 'Loungewear week'],
};
