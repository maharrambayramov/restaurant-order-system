import { HttpError } from '../errors.js';

export function toPublicItem(item) {
  return {
    id: item.id,
    categoryId: item.category_id,
    name: item.name,
    description: item.description,
    priceCents: item.price_cents,
    emoji: item.emoji,
    prepMinutes: item.prep_minutes,
    available: Boolean(item.available),
  };
}

/** Menu grouped by category. Customers only see available items. */
export function getMenu(db, { includeUnavailable = false } = {}) {
  const categories = db.prepare('SELECT id, name FROM categories ORDER BY sort_order, id').all();
  const items = db
    .prepare(
      `SELECT * FROM menu_items ${includeUnavailable ? '' : 'WHERE available = 1'} ORDER BY id`,
    )
    .all();
  return categories.map((category) => ({
    id: category.id,
    name: category.name,
    items: items.filter((item) => item.category_id === category.id).map(toPublicItem),
  }));
}

/** Validates admin input for creating or updating a menu item. */
export function parseMenuItemInput(db, body) {
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
  if (!name) throw new HttpError(400, 'Name is required');

  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 300) : '';

  const priceCents = Number(body.priceCents);
  if (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > 100000) {
    throw new HttpError(400, 'Price must be between 0 and 1000');
  }

  const prepMinutes = Number(body.prepMinutes ?? 10);
  if (!Number.isInteger(prepMinutes) || prepMinutes < 1 || prepMinutes > 120) {
    throw new HttpError(400, 'Preparation time must be between 1 and 120 minutes');
  }

  const categoryId = Number(body.categoryId);
  if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(categoryId)) {
    throw new HttpError(400, 'Unknown category');
  }

  const emoji = typeof body.emoji === 'string' && body.emoji.trim() ? body.emoji.trim().slice(0, 8) : '🍽️';
  const available = body.available === undefined ? 1 : body.available ? 1 : 0;

  return { name, description, priceCents, prepMinutes, categoryId, emoji, available };
}

export function getMenuItem(db, id) {
  const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
  if (!item) throw new HttpError(404, 'Menu item not found');
  return toPublicItem(item);
}

export function createMenuItem(db, input) {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO menu_items (category_id, name, description, price_cents, emoji, prep_minutes, available)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(input.categoryId, input.name, input.description, input.priceCents, input.emoji,
      input.prepMinutes, input.available);
  return getMenuItem(db, lastInsertRowid);
}

export function updateMenuItem(db, id, input) {
  getMenuItem(db, id);
  db.prepare(
    `UPDATE menu_items
     SET category_id = ?, name = ?, description = ?, price_cents = ?, emoji = ?, prep_minutes = ?, available = ?
     WHERE id = ?`,
  ).run(input.categoryId, input.name, input.description, input.priceCents, input.emoji,
    input.prepMinutes, input.available, id);
  return getMenuItem(db, id);
}

export function deleteMenuItem(db, id) {
  getMenuItem(db, id);
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
}
