import { cat, grid, item } from './helpers.mjs';

export default {
  id: 'sports',
  label: 'Sports and outdoors',
  presets: ['sports'],
  categories: [
    cat(
      'Footwear',
      item('Running Shoes', 8900, { opts: grid(['41', '42', '43'], ['Black', 'Blue']) }),
      item('Football Boots', 7600, { opts: grid(['41', '42'], ['Red']) }),
      item('Training Sneakers', 6400, { opts: grid(['40', '42'], ['Grey', 'White']) }),
      item('Sports Sandals', 2900, { opts: grid(['41', '43'], ['Black']) }),
    ),
    cat(
      'Fitness',
      item('Yoga Mat 6mm', 2400, { opts: grid(['Standard'], ['Purple', 'Teal']) }),
      item('Dumbbell Pair 10kg', 6800),
      item('Resistance Bands Set', 1900),
      item('Skipping Rope', 650),
      item('Gym Gloves', 1100, { opts: grid(['M', 'L'], ['Black']) }),
    ),
    cat(
      'Team sports',
      item('Cricket Bat English Willow', 21500),
      item('Tennis Ball Pack of 6', 1400),
      item('Football Size 5', 3200),
      item('Badminton Racket Pair', 5600),
      item('Cricket Gloves', 3900, { opts: grid(['Youth', 'Adult'], ['White']) }),
    ),
    cat(
      'Bags and bottles',
      item('Gym Duffel Bag', 4200, { opts: grid(['Standard'], ['Black', 'Navy']) }),
      item('Steel Water Bottle 1L', 1800, { opts: grid(['Standard'], ['Red', 'Blue']) }),
      item('Hiking Backpack 40L', 9800),
      item('Sports Towel', 700),
    ),
  ],
  filter: { label: 'Sport', values: ['Running', 'Cricket', 'Football', 'Gym', 'Yoga'] },
  promos: ['Match day', 'Gym starter', 'Run club'],
};
