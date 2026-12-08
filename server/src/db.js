import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { hashPassword } from './auth.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY,
  name        TEXT    NOT NULL UNIQUE,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS menu_items (
  id            INTEGER PRIMARY KEY,
  category_id   INTEGER NOT NULL REFERENCES categories(id),
  name          TEXT    NOT NULL,
  description   TEXT    NOT NULL DEFAULT '',
  price_cents   INTEGER NOT NULL CHECK (price_cents >= 0),
  emoji         TEXT    NOT NULL DEFAULT '🍽️',
  prep_minutes  INTEGER NOT NULL DEFAULT 10 CHECK (prep_minutes > 0),
  available     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('admin', 'kitchen'))
);

CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY,
  code           TEXT    NOT NULL UNIQUE,
  customer_name  TEXT    NOT NULL,
  table_number   INTEGER,
  note           TEXT    NOT NULL DEFAULT '',
  status         TEXT    NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'preparing', 'ready', 'served', 'cancelled')),
  total_cents    INTEGER NOT NULL,
  est_minutes    INTEGER NOT NULL,
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id                INTEGER PRIMARY KEY,
  order_id          INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id      INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
  name              TEXT    NOT NULL,
  emoji             TEXT    NOT NULL,
  unit_price_cents  INTEGER NOT NULL,
  quantity          INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS order_events (
  id          INTEGER PRIMARY KEY,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status      TEXT    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
`;

const SEED_MENU = [
  ['Starters', [
    ['Qutab with greens', 'Thin griddled flatbread filled with fresh herbs, served with sumac and yogurt.', 450, '🫓', 8],
    ['Lentil soup', 'Red lentil soup with lemon, mint butter and toasted bread.', 380, '🥣', 5],
    ['Shepherd salad', 'Tomato, cucumber, onion and parsley with olive oil and pomegranate sauce.', 400, '🥗', 5],
  ]],
  ['Mains', [
    ['Shah plov', 'Saffron rice baked in a crispy lavash crust with lamb, chestnuts and dried fruit.', 1400, '🍛', 20],
    ['Grape-leaf dolma', 'Grape leaves stuffed with minced lamb and rice, garlic yogurt on the side.', 950, '🍃', 15],
    ['Dushbara', 'Tiny lamb dumplings in a clear broth with dried mint and vinegar.', 700, '🥟', 12],
  ]],
  ['Grill', [
    ['Lula kebab', 'Hand-minced lamb on a skewer, grilled over charcoal, with onion and sumac.', 1100, '🍢', 18],
    ['Chicken kebab', 'Marinated chicken thigh skewers with grilled tomatoes and lavash.', 1050, '🍗', 18],
    ['Grilled vegetables', 'Charcoal-grilled eggplant, pepper and tomato with fresh herbs.', 600, '🫑', 12],
  ]],
  ['Desserts', [
    ['Pakhlava', 'Layered pastry with walnuts, saffron and honey syrup.', 350, '🍯', 3],
    ['Shakarbura', 'Crescent pastry with sweet almond filling and hand-pinched pattern.', 300, '🥐', 3],
    ['Ice cream', 'Two scoops: vanilla and pistachio.', 400, '🍨', 3],
  ]],
  ['Drinks', [
    ['Black tea with thyme', 'Pot of Lankaran tea with fresh thyme, served with jam.', 250, '🫖', 4],
    ['Ayran', 'Chilled salted yogurt drink.', 200, '🥛', 2],
    ['Fresh lemonade', 'Lemon, mint and tarragon.', 350, '🍋', 4],
  ]],
];

function seed(db, { adminPassword, kitchenPassword }) {
  const { n: categories } = db.prepare('SELECT COUNT(*) AS n FROM categories').get();
  if (categories === 0) {
    const insertCategory = db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)');
    const insertItem = db.prepare(
      `INSERT INTO menu_items (category_id, name, description, price_cents, emoji, prep_minutes)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    SEED_MENU.forEach(([category, items], index) => {
      const { lastInsertRowid } = insertCategory.run(category, index);
      for (const item of items) insertItem.run(lastInsertRowid, ...item);
    });
  }

  const { n: users } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (users === 0) {
    const insertUser = db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)');
    insertUser.run('admin', hashPassword(adminPassword), 'admin');
    insertUser.run('kitchen', hashPassword(kitchenPassword), 'kitchen');
  }
}

export function openDb(file, credentials) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  seed(db, credentials);
  return db;
}

/** Runs fn inside a transaction and returns its result. */
export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
