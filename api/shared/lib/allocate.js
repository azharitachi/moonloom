// Splits `total` over weights in whole rupees, largest remainder first, so the parts add up exactly.
export function allocate(total, weights) {
  const sum = weights.reduce((currentTotal, weight) => currentTotal + weight, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const raw = weights.map((weight) => (weight / sum) * total);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((currentTotal, item) => currentTotal + item, 0);
  raw
    .map((item, index) => [item - Math.floor(item), index])
    .sort((first, right) => right[0] - first[0])
    .forEach(([, index]) => {
      if (left > 0) {
        out[index] += 1;
        left -= 1;
      }
    });
  return out;
}
