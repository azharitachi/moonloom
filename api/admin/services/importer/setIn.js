// Sets a value deep inside an object without changing the original.
export function setIn(obj, path, value) {
  const [head, ...rest] = path;
  return { ...obj, [head]: rest.length ? setIn(obj[head] ?? {}, rest, value) : value };
}
