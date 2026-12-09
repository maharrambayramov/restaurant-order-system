/**
 * Demo mode: a small in-browser copy of the Express API.
 *
 * Used by the GitHub Pages build (VITE_DEMO=true), where there is no backend.
 * Data lives in localStorage, and "real-time" events travel between open tabs
 * with BroadcastChannel (plus a local emitter for the same tab), replacing Socket.IO.
 * The rules (validation, status transitions, price calculation, stats) mirror
 * server/src/services/*.js so the demo behaves like the real app.
 */
import { SEED_MENU } from '../../../server/src/seedMenu.js';
import { DEMO } from './demo.js';

const DB_KEY = 'demoDb';
const CHANNEL = 'restaurant-demo';

// Same demo accounts as the README / server defaults. Only used in the browser demo.
const DEMO_USERS = [
  { id: 1, username: 'admin', password: 'admin123', role: 'admin' },
  { id: 2, username: 'kitchen', password: 'kitchen123', role: 'kitchen' },
];

const STATUSES = ['pending', 'preparing', 'ready', 'served', 'cancelled'];
const ACTIVE_STATUSES = ['pending', 'preparing', 'ready'];
const TRANSITIONS = {
  pending: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served'],
  served: [],
  cancelled: [],
};
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- Storage ----------

function seedDb() {
  const categories = [];
  const menuItems = [];
  SEED_MENU.forEach(([name, items], index) => {
    const categoryId = index + 1;
    categories.push({ id: categoryId, name, sortOrder: index });
    for (const [itemName, description, priceCents, emoji, prepMinutes] of items) {
      menuItems.push({
        id: menuItems.length + 1, categoryId, name: itemName, description, priceCents, emoji, prepMinutes,
        available: true,
      });
    }
  });
  return { categories, menuItems, orders: [], nextItemId: menuItems.length + 1, nextOrderId: 1 };
}

function loadDb() {
  try {
    const saved = JSON.parse(localStorage.getItem(DB_KEY));
    if (saved && Array.isArray(saved.menuItems) && Array.isArray(saved.orders)) return saved;
  } catch {
    // fall through to a fresh database
  }
  const db = seedDb();
  saveDb(db);
  return db;
}

function saveDb(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

/** Wipes demo data (orders, menu edits) and tells every open tab. */
export function resetDemoData() {
  saveDb(seedDb());
  localStorage.removeItem('myOrders');
  emitCrossTab('menu:updated');
  emitCrossTab('demo:reset');
}

// ---------- Events (replaces Socket.IO) ----------

const listeners = new Map();
const channel = DEMO && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;

function dispatch(event, payload) {
  for (const handler of listeners.get(event) ?? []) handler(payload);
}

function emit(event, payload) {
  dispatch(event, payload); // this tab
  channel?.postMessage({ event, payload }); // other tabs
}

if (channel) {
  channel.onmessage = (message) => dispatch(message.data.event, message.data.payload);
} else if (DEMO && typeof window !== 'undefined') {
  // Fallback for browsers without BroadcastChannel: the storage event fires in other tabs.
  window.addEventListener('storage', (event) => {
    if (event.key !== 'demoEvent' || !event.newValue) return;
    const { event: name, payload } = JSON.parse(event.newValue);
    dispatch(name, payload);
  });
}

function emitCrossTab(event, payload) {
  if (channel) return emit(event, payload);
  dispatch(event, payload);
  localStorage.setItem('demoEvent', JSON.stringify({ event, payload, t: Date.now() }));
}

/** Object with the same on/off/emit shape the pages use on a Socket.IO client. */
export function createDemoSocket() {
  return {
    on(event, handler) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
    },
    off(event, handler) {
      listeners.get(event)?.delete(handler);
    },
    emit(event, ...args) {
      // "order:track" joins a room on the real server; here every tab hears every update.
      const ack = args.find((arg) => typeof arg === 'function');
      if (ack) ack({ ok: true });
    },
    disconnect() {},
  };
}

// ---------- Auth ----------

const b64url = (value) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Unsigned JWT-shaped token so AuthContext can read it the same way. Demo only. */
function makeDemoToken(user) {
  const payload = {
    sub: user.id, username: user.username, role: user.role, exp: Math.floor(Date.now() / 1000) + 12 * 3600,
  };
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(payload)}.demo`;
}

function userFromToken(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function requireRole(token, ...roles) {
  const user = token && userFromToken(token);
  if (!user) throw new HttpError(401, 'Please log in');
  if (!roles.includes(user.role)) throw new HttpError(403, 'Not allowed');
  return user;
}

// ---------- Menu ----------

function getMenu(db, { includeUnavailable = false } = {}) {
  return [...db.categories]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map((category) => ({
      id: category.id,
      name: category.name,
      items: db.menuItems
        .filter((item) => item.categoryId === category.id && (includeUnavailable || item.available))
        .sort((a, b) => a.id - b.id)
        .map((item) => ({ ...item })),
    }));
}

function parseMenuItemInput(db, body) {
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
  if (!db.categories.some((category) => category.id === categoryId)) throw new HttpError(400, 'Unknown category');
  const emoji = typeof body.emoji === 'string' && body.emoji.trim() ? body.emoji.trim().slice(0, 8) : '🍽️';
  const available = body.available === undefined ? true : Boolean(body.available);
  return { name, description, priceCents, prepMinutes, categoryId, emoji, available };
}

function findMenuItem(db, id) {
  const item = db.menuItems.find((candidate) => candidate.id === id);
  if (!item) throw new HttpError(404, 'Menu item not found');
  return item;
}

// ---------- Orders ----------

function generateCode(db) {
  let code;
  do {
    code = '';
    const random = crypto.getRandomValues(new Uint32Array(8));
    for (const n of random) code += CODE_ALPHABET[n % CODE_ALPHABET.length];
  } while (db.orders.some((order) => order.code === code));
  return code;
}

const isValidCode = (code) => typeof code === 'string' && /^[A-Z2-9]{8}$/.test(code);
const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function createOrder(db, body) {
  const customerName = cleanText(body?.customerName, 60);
  if (!customerName) throw new HttpError(400, 'Please enter your name');

  let tableNumber = null;
  if (body.tableNumber !== undefined && body.tableNumber !== null && body.tableNumber !== '') {
    tableNumber = Number(body.tableNumber);
    if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > 200) {
      throw new HttpError(400, 'Table number must be between 1 and 200');
    }
  }
  if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, 'Your cart is empty');
  if (body.items.length > 30) throw new HttpError(400, 'Too many different items');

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
    if (quantity > 20) throw new HttpError(400, 'Maximum 20 of one item per order');
  }

  let totalCents = 0;
  let longestPrep = 0;
  let portions = 0;
  const items = [];
  for (const [id, quantity] of quantities) {
    const item = db.menuItems.find((candidate) => candidate.id === id);
    if (!item) throw new HttpError(400, 'Some items in your cart no longer exist');
    if (!item.available) throw new HttpError(409, `Sorry, ${item.name} is sold out`);
    totalCents += item.priceCents * quantity;
    longestPrep = Math.max(longestPrep, item.prepMinutes);
    portions += quantity;
    items.push({ menuItemId: id, name: item.name, emoji: item.emoji, unitPriceCents: item.priceCents, quantity });
  }

  const now = new Date().toISOString();
  const order = {
    id: db.nextOrderId,
    code: generateCode(db),
    customerName,
    tableNumber,
    note: cleanText(body.note, 300),
    status: 'pending',
    totalCents,
    estMinutes: Math.min(longestPrep + Math.max(0, portions - 1), 60),
    createdAt: now,
    updatedAt: now,
    items,
    events: [{ status: 'pending', at: now }],
  };
  db.nextOrderId += 1;
  db.orders.push(order);
  return order;
}

function changeStatus(db, id, status) {
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Unknown status');
  const order = db.orders.find((candidate) => candidate.id === id);
  if (!order) throw new HttpError(404, 'Order not found');
  if (!TRANSITIONS[order.status].includes(status)) {
    throw new HttpError(409, `Cannot change order from "${order.status}" to "${status}"`);
  }
  const now = new Date().toISOString();
  order.status = status;
  order.updatedAt = now;
  order.events.push({ status, at: now });
  return order;
}

function getStats(db) {
  const today = new Date().toISOString().slice(0, 10); // UTC day, like the server
  const todays = db.orders.filter((order) => order.createdAt.slice(0, 10) === today);
  const counted = todays.filter((order) => order.status !== 'cancelled');
  const revenueCents = counted.reduce((sum, order) => sum + order.totalCents, 0);

  const byStatus = {};
  for (const order of todays) byStatus[order.status] = (byStatus[order.status] || 0) + 1;

  const top = new Map();
  for (const order of counted) {
    for (const item of order.items) {
      const key = `${item.name}|${item.emoji}`;
      const row = top.get(key) ?? { name: item.name, emoji: item.emoji, quantity: 0, revenueCents: 0 };
      row.quantity += item.quantity;
      row.revenueCents += item.quantity * item.unitPriceCents;
      top.set(key, row);
    }
  }

  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0 }));
  for (const order of todays) hourly[new Date(order.createdAt).getUTCHours()].orders += 1;

  return {
    orders: todays.length,
    revenueCents,
    averageCents: counted.length ? Math.round(revenueCents / counted.length) : 0,
    byStatus,
    topItems: [...top.values()]
      .sort((a, b) => b.quantity - a.quantity || b.revenueCents - a.revenueCents)
      .slice(0, 5),
    hourly,
    recent: [...db.orders].sort((a, b) => b.id - a.id).slice(0, 10).map((order) => ({
      id: order.id, code: order.code, customerName: order.customerName, tableNumber: order.tableNumber,
      status: order.status, totalCents: order.totalCents, createdAt: order.createdAt,
    })),
  };
}

const clone = (value) => JSON.parse(JSON.stringify(value));

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid id');
  return id;
}

// ---------- Router ----------

function route(method, path, body, token) {
  const db = loadDb();
  let match;

  if (method === 'GET' && path === '/health') return { ok: true, demo: true };
  if (method === 'GET' && path === '/menu') return getMenu(db);

  if (method === 'POST' && path === '/orders') {
    const order = createOrder(db, body);
    saveDb(db);
    emitCrossTab('order:new', clone(order));
    return clone(order);
  }

  if (method === 'GET' && (match = path.match(/^\/orders\/([^/]+)$/))) {
    const code = decodeURIComponent(match[1]).toUpperCase();
    const order = isValidCode(code) && db.orders.find((candidate) => candidate.code === code);
    if (!order) throw new HttpError(404, 'Order not found');
    return clone(order);
  }

  if (method === 'POST' && path === '/auth/login') {
    const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const user = DEMO_USERS.find((candidate) => candidate.username === username);
    if (!user || body.password !== user.password) throw new HttpError(401, 'Wrong username or password');
    const publicUser = { id: user.id, username: user.username, role: user.role };
    return { token: makeDemoToken(publicUser), user: publicUser };
  }

  if (method === 'GET' && path === '/kitchen/orders') {
    requireRole(token, 'kitchen', 'admin');
    return clone(db.orders
      .filter((order) => ACTIVE_STATUSES.includes(order.status))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  }

  if (method === 'PATCH' && (match = path.match(/^\/orders\/([^/]+)\/status$/))) {
    requireRole(token, 'kitchen', 'admin');
    const order = changeStatus(db, parseId(match[1]), body?.status);
    saveDb(db);
    emitCrossTab('order:updated', clone(order));
    return clone(order);
  }

  if (method === 'GET' && path === '/admin/menu') {
    requireRole(token, 'admin');
    return getMenu(db, { includeUnavailable: true });
  }

  if (method === 'POST' && path === '/admin/menu-items') {
    requireRole(token, 'admin');
    const item = { id: db.nextItemId, ...parseMenuItemInput(db, body) };
    db.nextItemId += 1;
    db.menuItems.push(item);
    saveDb(db);
    emitCrossTab('menu:updated');
    return { ...item };
  }

  if ((match = path.match(/^\/admin\/menu-items\/([^/]+)$/)) && (method === 'PUT' || method === 'DELETE')) {
    requireRole(token, 'admin');
    const id = parseId(match[1]);
    const item = findMenuItem(db, id);
    if (method === 'PUT') Object.assign(item, parseMenuItemInput(db, body));
    else db.menuItems = db.menuItems.filter((candidate) => candidate.id !== id);
    saveDb(db);
    emitCrossTab('menu:updated');
    return method === 'PUT' ? { ...item } : null;
  }

  if (method === 'GET' && path === '/admin/stats') {
    requireRole(token, 'admin');
    return getStats(db);
  }

  throw new HttpError(404, 'Not found');
}

/** Same contract as api(): resolves with data, or throws an Error with .status. */
export async function demoRequest(path, { method = 'GET', body, token } = {}) {
  await new Promise((resolve) => setTimeout(resolve, 80)); // feel like a network call
  // JSON round-trip so callers never share objects with the "database".
  return route(method, path, body === undefined ? undefined : JSON.parse(JSON.stringify(body)), token);
}
