// Small colour helpers shared by the store pages (web/src/shared/lib/theme.js) and the emails (services/email/palette.js).
export const hex = (item) => [1, 3, 5].map((entry) => parseInt(item.slice(entry, entry + 2), 16));
const toHex = (item) =>
  `#${item
    .map((entry) =>
      Math.round(Math.max(0, Math.min(255, entry)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
export const mix = (value, other, text) => {
  const currentHex = hex(value);
  const year = hex(other);
  return toHex(currentHex.map((item, index) => item + (year[index] - item) * text));
};
// readable text colour on top of a background
export const onColor = (bg) => {
  const [result, group, value] = hex(bg);
  return (result * 299 + group * 587 + value * 114) / 1000 > 150 ? '#111111' : '#ffffff';
};
export const rgba = (item, value) => `rgba(${hex(item).join(',')},${value})`;
