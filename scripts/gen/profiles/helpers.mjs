// Small builders so each store type's catalogue reads like a price list.
// item(name, price, { opts, stock, cost, rx, expiry }): opts = list of [option1, option2] pairs (the store's two variant options).
export const item = (name, price, options = {}) => ({
  name,
  price,
  cost: options.cost ?? Math.round(price * 0.6),
  opts: options.opts?.length ? options.opts : [['Standard', 'Standard']],
  stock: options.stock ?? 20,
  rx: !!options.rx,
  expiry: !!options.expiry,
});
export const cat = (name, ...items) => ({ name, items });
// every combination of two lists: grid(['S','M'], ['Black','White']) -> [['S','Black'],['S','White'],['M','Black'],['M','White']]
export const grid = (value, other = ['Standard']) =>
  value.flatMap((entry) => other.map((element) => [entry, element]));
// one list as option1 with a plain second option
export const only = (value) => value.map((entry) => [entry, 'Standard']);
