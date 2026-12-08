import { randomInt } from 'node:crypto';
import { transaction } from '../db.js';
import { HttpError } from '../errors.js';

export const STATUSES = ['pending', 'preparing', 'ready', 'served', 'cancelled'];
export const ACTIVE_STATUSES = ['pending', 'preparing', 'ready'];

/** Which status an order may move to from its current status. */
export const TRANSITIONS = {
  pending: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served'],
  served: [],
  cancelled: [],
};

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ITEMS_PER_LINE = 20;
const MAX_LINES = 30;

function generateCode() {
  let code = '';
  for (let i = 0; i < 8; i += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

export function isValidCode(code) {
  return typeof code === 'string' && /^[A-Z2-9]{8}$/.test(code);
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Validates the request body and returns a normalized order draft. */
export function parseOrderInput(body) {
  const customerName = cleanText(body?.customerName, 60);
  if (!customerName) throw new HttpError(400, 'Please enter your name');

  let tableNumber = null;
  if (body.tableNumber !== undefined && body.tableNumber !== null && body.tableNumber !== '') {
    tableNumber = Number(body.tableNumber);
    if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > 200) {
      throw new HttpError(400, 'Table number must be between 1 and 200');
    }
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new HttpError(400, 'Your cart is empty');
  }
  if (body.items.length > MAX_LINES) throw new HttpError(400, 'Too many different items');

  const quantities = new Map();
  for (const line of body.items) {
    const id = Number(line?.menuItemId);
    const quantity = Number(line?.quantity);
    if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1) {
      throw new HttpError(400, 'Invalid cart item');
    }
    quantities.set(id, (quantities.get(id) || 0) + quantity);
  }
  for (const quantity of quantities.values()) {
    if (quantity > MAX_ITEMS_PER_LINE) {
      throw new HttpError(400, `Maximum ${MAX_ITEMS_PER_LINE} of one item per order`);
    }
  }

  return { customerName, tableNumber, note: cleanText(body.note, 300), quantities };
}

export function getOrderById(db, id) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  return order ? withDetails(db, order) : null;
}

export function getOrderByCode(db, code) {
  const order = db.prepare('SELECT * FROM orders WHERE code = ?').get(code);
  return order ? withDetails(db, order) : null;
}

function withDetails(db, order) {
  const items = db
    .prepare(
      `SELECT menu_item_id, name, emoji, unit_price_cents, quantity
       FROM order_items WHERE order_id = ? ORDER BY id`,
    )
    .all(order.id);
  const events = db
    .prepare('SELECT status, created_at FROM order_events WHERE order_id = ? ORDER BY id')
    .all(order.id);
  return { ...order, items, events };
}

export function createOrder(db, input) {
  const ids = [...input.quantities.keys()];
  const placeholders = ids.map(() => '?').join(',');
  const menuItems = db
    .prepare(`SELECT * FROM menu_items WHERE id IN (${placeholders})`)
    .all(...ids);
  const byId = new Map(menuItems.map((item) => [item.id, item]));

  for (const id of ids) {
    const item = byId.get(id);
    if (!item) throw new HttpError(400, 'Some items in your cart no longer exist');
    if (!item.available) throw new HttpError(409, `Sorry, ${item.name} is sold out`);
  }

  // Prices always come from the database, never from the client.
  let totalCents = 0;
  let longestPrep = 0;
  let portions = 0;
  for (const [id, quantity] of input.quantities) {
    const item = byId.get(id);
    totalCents += item.price_cents * quantity;
    longestPrep = Math.max(longestPrep, item.prep_minutes);
    portions += quantity;
  }
  // Simple estimate: the slowest dish plus one extra minute for every additional portion.
  const estMinutes = Math.min(longestPrep + Math.max(0, portions - 1), 60);

  const orderId = transaction(db, () => {
    let code = generateCode();
    while (db.prepare('SELECT 1 FROM orders WHERE code = ?').get(code)) code = generateCode();

    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO orders (code, customer_name, table_number, note, total_cents, est_minutes)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(code, input.customerName, input.tableNumber, input.note, totalCents, estMinutes);

    const insertItem = db.prepare(
      `INSERT INTO order_items (order_id, menu_item_id, name, emoji, unit_price_cents, quantity)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const [id, quantity] of input.quantities) {
      const item = byId.get(id);
      insertItem.run(lastInsertRowid, id, item.name, item.emoji, item.price_cents, quantity);
    }
    db.prepare('INSERT INTO order_events (order_id, status) VALUES (?, ?)').run(lastInsertRowid, 'pending');
    return lastInsertRowid;
  });

  return getOrderById(db, orderId);
}

export function changeStatus(db, id, status) {
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status');
  const order = db.prepare('SELECT id, status FROM orders WHERE id = ?').get(id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (!TRANSITIONS[order.status].includes(status)) {
    throw new HttpError(409, `Cannot change order from "${order.status}" to "${status}"`);
  }
  transaction(db, () => {
    db.prepare(
      `UPDATE orders SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    ).run(status, id);
    db.prepare('INSERT INTO order_events (order_id, status) VALUES (?, ?)').run(id, status);
  });
  return getOrderById(db, id);
}

export function listKitchenOrders(db) {
  const active = db
    .prepare(
      `SELECT * FROM orders WHERE status IN ('pending', 'preparing', 'ready') ORDER BY created_at`,
    )
    .all();
  return active.map((order) => withDetails(db, order));
}

/** Public view of an order: everything except internal ids. */
export function toPublicOrder(order) {
  const { id, code, customer_name, table_number, note, status, total_cents, est_minutes,
    created_at, updated_at, items, events } = order;
  return {
    id, code, customerName: customer_name, tableNumber: table_number, note, status,
    totalCents: total_cents, estMinutes: est_minutes, createdAt: created_at, updatedAt: updated_at,
    items: items.map((item) => ({
      menuItemId: item.menu_item_id, name: item.name, emoji: item.emoji,
      unitPriceCents: item.unit_price_cents, quantity: item.quantity,
    })),
    events: events.map((event) => ({ status: event.status, at: event.created_at })),
  };
}
