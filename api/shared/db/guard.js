// Fails a whole batch when `cond` is true: two inserts with the same key cannot both be saved, so the second one
// fails exactly when the condition holds and everything in the batch is rolled back. Used to stop two buyers taking the last item.
export const failIf = (cond, params = []) =>
  [1, 2].map(() => [`INSERT INTO pos_guard (k) SELECT 'g' WHERE ${cond}`, params]);
