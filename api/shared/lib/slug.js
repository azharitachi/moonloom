// Turns a name into a web address piece ("Red Shirt" -> "red-shirt") and makes it unique.
export const slugify = (text) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'item';

// Returns a slug not used by another row in `table` (table name is never user input).
export async function uniqueSlug(db, table, base, excludeId = null) {
  const root = slugify(base);
  let slug = root;
  for (let counter = 2; counter < 50; counter++) {
    const row = await db.first(`SELECT id FROM ${table} WHERE slug = ?`, [slug]);
    if (!row || row.id === excludeId) return slug;
    slug = `${root}-${counter}`;
  }
  return `${root}-${Date.now()}`;
}
