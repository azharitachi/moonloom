// Barcodes: what a scanner reads. One barcode belongs to one variant in the whole store.
import { badRequest, conflict } from '../../lib/http.js';
import { nowIso } from '../../lib/ids.js';
import { optionText } from '../../lib/options.js';

const BARCODE_MAX = 48;

// '' / null -> null (no barcode). undefined -> undefined (leave what is there alone).
export function normalizeBarcode(raw, label = 'Barcode') {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  if (text.length < 3 || text.length > BARCODE_MAX)
    throw badRequest(`${label} must be 3 to ${BARCODE_MAX} characters`);
  if (!/^[A-Za-z0-9][A-Za-z0-9\-_./+]*$/.test(text))
    throw badRequest(`${label} can only have letters, numbers and - _ . / +`);
  return text;
}

// entries: [{ variantId, barcode, label }]. Throws when a barcode is twice in the list, or belongs to another variant already.
export async function assertFree(db, entries) {
  const list = entries.filter((entry) => entry.barcode);
  const seen = new Map();
  for (const item of list) {
    const lowerCase = item.barcode.toLowerCase();
    if (seen.has(lowerCase) && seen.get(lowerCase) !== item.variantId)
      throw badRequest(
        `Barcode ${item.barcode} is used twice in this list. Each barcode belongs to one item.`,
      );
    seen.set(lowerCase, item.variantId);
  }
  for (const item of list) {
    const row = await db.first(
      `SELECT b.variant_id, p.name, v.size, v.color, v.extra FROM variant_barcodes b
       JOIN product_variants v ON v.id = b.variant_id JOIN products p ON p.id = v.product_id WHERE LOWER(b.barcode) = LOWER(?)`,
      [item.barcode],
    );
    if (row && row.variant_id !== item.variantId) {
      throw conflict(
        `Barcode ${item.barcode} is already used by "${row.name}" (${optionText(row, null, { sizeFirst: true }) || 'Standard'}). A barcode can belong to one item only.`,
      );
    }
  }
}

// Replaces the barcode of one variant (null removes it). Must run after the variant row exists.
export const barcodeStatements = (variantId, barcode) => [
  ['DELETE FROM variant_barcodes WHERE variant_id = ?', [variantId]],
  ...(barcode
    ? [
        [
          'INSERT INTO variant_barcodes (barcode, variant_id, created_at) VALUES (?, ?, ?)',
          [barcode, variantId, nowIso()],
        ],
      ]
    : []),
];

export const findByBarcode = (db, code) =>
  db.first('SELECT variant_id FROM variant_barcodes WHERE LOWER(barcode) = LOWER(?)', [
    String(code || '').trim(),
  ]);
