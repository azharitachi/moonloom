// Fake data for the designer's live preview and test sends.
export const sampleData = (site) => ({
  ret: {
    reason: 'Does not fit',
    refund: 2400,
    seller_note: 'Please send it back within 3 days.',
    items: [{ name: 'Sample product one', qty: 1, price: 2400 }],
  },
  product: { name: 'Sample product one', slug: 'sample-product-one', price: 2400, image: '' },
  user: { name: 'Ayesha Khan', email: 'ayesha@example.com' },
  appointment: {
    number: 'ML-261119-0042',
    service: 'Haircut and blow dry',
    provider: 'Sana',
    day: '2026-12-12',
    start: '15:30',
    duration: 60,
    price: 2500,
  },
  place: 'Find us on the first floor of the Garden Plaza.',
  note: 'There is no charge for this cancellation.',
  order: {
    order_number: 'ML-261119-0042',
    customer_name: 'Ayesha Khan',
    email: 'ayesha@example.com',
    phone: '0300 1234567',
    address: '12 Garden Road',
    city: 'Lahore',
    payment_method: 'cod',
    subtotal: 4800,
    shipping: 250,
    total: 5050,
    status: 'shipped',
    tracking: {
      carrier: 'TCS',
      tracking_number: '779012345678',
      tracking_url: 'https://www.tcsexpress.com',
    },
    items: [
      { name: 'Sample product one', size: 'M', color: 'Blue', price: 2400, qty: 1 },
      { name: 'Sample product two', size: 'Standard', color: 'Standard', price: 1200, qty: 2 },
    ],
  },
});
