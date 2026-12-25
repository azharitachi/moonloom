import { cat, item, only } from './helpers.mjs';
// Medicines. `rx: true` = prescription only; those can be bought only with an approved prescription.
export default {
  id: 'pharmacy',
  label: 'Pharmacy',
  presets: [],
  categories: [
    cat(
      'Pain and fever',
      item('Paracetamol 500mg Tablets', 60, {
        opts: only(['Strip of 10', 'Box of 100']),
        stock: 120,
        expiry: true,
      }),
      item('Ibuprofen 400mg Tablets', 120, {
        opts: only(['Strip of 10']),
        stock: 80,
        expiry: true,
      }),
      item('Diclofenac Gel 30g', 280, { expiry: true }),
      item('Mefenamic Acid 500mg', 140, { opts: only(['Strip of 10']), rx: true, expiry: true }),
    ),
    cat(
      'Cold and allergy',
      item('Cetirizine 10mg Tablets', 90, { opts: only(['Strip of 10']), expiry: true }),
      item('Cough Syrup 100ml', 220, { expiry: true }),
      item('Nasal Spray 15ml', 310, { expiry: true }),
      item('Loratadine 10mg', 130, { opts: only(['Strip of 10']), expiry: true }),
      item('Throat Lozenges', 120, { opts: only(['Pack of 12']), stock: 90, expiry: true }),
    ),
    cat(
      'Vitamins and supplements',
      item('Vitamin C 1000mg', 750, { opts: only(['30 tablets', '60 tablets']), expiry: true }),
      item('Vitamin D3 50000IU', 480, { expiry: true }),
      item('Multivitamin Daily', 1250, { opts: only(['30 tablets']), expiry: true }),
      item('Calcium with D3', 690, { expiry: true }),
      item('Omega-3 Capsules', 1800, { opts: only(['60 capsules']), expiry: true }),
    ),
    cat(
      'Prescription medicines',
      item('Amoxicillin 500mg Capsules', 380, {
        opts: only(['Strip of 10']),
        rx: true,
        expiry: true,
      }),
      item('Azithromycin 500mg', 520, { opts: only(['Strip of 3']), rx: true, expiry: true }),
      item('Insulin Pen', 2900, { rx: true, expiry: true, stock: 15 }),
      item('Metformin 500mg', 160, { opts: only(['Strip of 10']), rx: true, expiry: true }),
      item('Amlodipine 5mg', 190, { opts: only(['Strip of 10']), rx: true, expiry: true }),
    ),
    cat(
      'Health devices and care',
      item('Digital Thermometer', 650),
      item('Blood Pressure Monitor', 5900, { stock: 10 }),
      item('Glucometer with 25 strips', 3800),
      item('First Aid Kit', 1400),
      item('Face Masks Box of 50', 480, { stock: 80, expiry: true }),
      item('Hand Sanitizer 250ml', 260, { stock: 100, expiry: true }),
    ),
  ],
  filter: { label: 'Type', values: ['Tablet', 'Syrup', 'Capsule', 'Device', 'Supplement'] },
  promos: ['Health week', 'Vitamin bundle', 'Winter care'],
};
