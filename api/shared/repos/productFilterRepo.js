// Links products to the values of custom filters (brand, material, type ...).
export async function valueIdsFor(db, productId) {
  const rows = await db.all('SELECT value_id FROM product_filter_values WHERE product_id = ?', [
    productId,
  ]);
  return rows.map((row) => row.value_id);
}

export const syncStatements = (productId, valueIds) => [
  ['DELETE FROM product_filter_values WHERE product_id = ?', [productId]],
  ...valueIds.map((id) => [
    'INSERT INTO product_filter_values (product_id, value_id) VALUES (?, ?)',
    [productId, id],
  ]),
];

// [{ label: 'Brand', values: ['Nidra'] }, ...] for the product page "Details" block.
export async function attributesFor(db, productId) {
  const rows = await db.all(
    `SELECT f.id AS filter_id, f.label AS filter_label, v.label AS value_label
     FROM product_filter_values pv
     JOIN filter_values v ON v.id = pv.value_id
     JOIN filters f ON f.id = v.filter_id
     WHERE pv.product_id = ? AND f.type = 'custom'
     ORDER BY f.sort_order, v.sort_order`,
    [productId],
  );
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.filter_id))
      grouped.set(row.filter_id, { label: row.filter_label, values: [] });
    grouped.get(row.filter_id).values.push(row.value_label);
  }
  return [...grouped.values()];
}
