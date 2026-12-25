// Splits a list into pieces of at most n items: chunk([1,2,3,4,5], 2) -> [[1,2],[3,4],[5]].
export const chunk = (list, number) => {
  const out = [];
  for (let index = 0; index < list.length; index += number)
    out.push(list.slice(index, index + number));
  return out;
};
