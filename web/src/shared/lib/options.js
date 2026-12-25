import { optionText } from './format.js';

// A product has two standard options (Colour = option2, Size = option1: the seller can rename them) and any number of extra
// options the seller adds under Appearance → Product options. `dims` lists them in the order shoppers pick them.
export const dimsOf = (options) => [
  { key: 'color', label: options.option2, standard: true },
  { key: 'size', label: options.option1, standard: true },
  ...(options.extra || []).map((event) => ({ key: event.key, label: event.label })),
];

export const valueOf = (variant, dim) =>
  dim.key === 'color'
    ? variant.color
    : dim.key === 'size'
      ? variant.size
      : variant.extra?.[dim.key] || '';

// "Black · M · Cotton" for lists and carts. "Standard" and empty values are left out.
export const variantText = (variant, glue) => {
  const text = optionText(variant.color, variant.size, ...Object.values(variant.extra || {}));
  return glue ? text.replace(/ · /g, glue) : text;
};
