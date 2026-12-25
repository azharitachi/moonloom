// Reads the store's subscription row.
export const get = (db) => db.first('SELECT * FROM subscription WHERE id = 1');
