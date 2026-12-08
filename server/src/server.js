import { createServer as createHttpServer } from 'node:http';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { openDb } from './db.js';
import { HttpError } from './errors.js';
import { requireRole, signToken, verifyPassword, verifyToken } from './auth.js';
import {
  changeStatus, createOrder, getOrderByCode, isValidCode,
  listKitchenOrders, parseOrderInput, toPublicOrder,
} from './services/orders.js';
import {
  createMenuItem, deleteMenuItem, getMenu, parseMenuItemInput, updateMenuItem,
} from './services/menu.js';
import { getStats } from './services/stats.js';

const CLIENT_DIST = fileURLToPath(new URL('../../client/dist', import.meta.url));

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(400, 'Invalid id');
  return id;
}

/**
 * Builds the HTTP server, the REST API and the Socket.IO layer.
 * Socket.IO rooms:
 *   - "kitchen"       staff (kitchen + admin) get every new / changed order
 *   - "order:<code>"  a customer tracking one order
 */
export function createServer(config) {
  const db = openDb(config.dbFile, config);
  const app = express();
  const httpServer = createHttpServer(app);
  const io = new Server(httpServer, { cors: { origin: config.clientOrigin } });

  const staffOnly = requireRole(config.jwtSecret, 'kitchen', 'admin');
  const adminOnly = requireRole(config.jwtSecret, 'admin');

  function broadcastOrder(order) {
    const publicOrder = toPublicOrder(order);
    io.to('kitchen').emit('order:updated', publicOrder);
    io.to(`order:${order.code}`).emit('order:updated', publicOrder);
  }
  const broadcastMenu = () => io.emit('menu:updated');

  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '20kb' }));

  // ---------- Public ----------
  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.get('/api/menu', (_req, res) => res.json(getMenu(db)));

  app.post('/api/orders', (req, res) => {
    const order = createOrder(db, parseOrderInput(req.body));
    const publicOrder = toPublicOrder(order);
    io.to('kitchen').emit('order:new', publicOrder);
    res.status(201).json(publicOrder);
  });

  app.get('/api/orders/:code', (req, res) => {
    const code = req.params.code.toUpperCase();
    const order = isValidCode(code) && getOrderByCode(db, code);
    if (!order) throw new HttpError(404, 'Order not found');
    res.json(toPublicOrder(order));
  });

  // ---------- Auth ----------
  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    const user = typeof username === 'string'
      && db.prepare('SELECT * FROM users WHERE username = ?').get(username.trim().toLowerCase());
    if (!user || typeof password !== 'string' || !verifyPassword(password, user.password_hash)) {
      throw new HttpError(401, 'Wrong username or password');
    }
    const publicUser = { id: user.id, username: user.username, role: user.role };
    res.json({ token: signToken(publicUser, config.jwtSecret), user: publicUser });
  });

  // ---------- Kitchen ----------
  app.get('/api/kitchen/orders', staffOnly, (_req, res) => {
    res.json(listKitchenOrders(db).map(toPublicOrder));
  });

  app.patch('/api/orders/:id/status', staffOnly, (req, res) => {
    const order = changeStatus(db, parseId(req.params.id), req.body?.status);
    broadcastOrder(order);
    res.json(toPublicOrder(order));
  });

  // ---------- Admin ----------
  app.get('/api/admin/menu', adminOnly, (_req, res) => {
    res.json(getMenu(db, { includeUnavailable: true }));
  });

  app.post('/api/admin/menu-items', adminOnly, (req, res) => {
    const item = createMenuItem(db, parseMenuItemInput(db, req.body));
    broadcastMenu();
    res.status(201).json(item);
  });

  app.put('/api/admin/menu-items/:id', adminOnly, (req, res) => {
    const item = updateMenuItem(db, parseId(req.params.id), parseMenuItemInput(db, req.body));
    broadcastMenu();
    res.json(item);
  });

  app.delete('/api/admin/menu-items/:id', adminOnly, (req, res) => {
    deleteMenuItem(db, parseId(req.params.id));
    broadcastMenu();
    res.status(204).end();
  });

  app.get('/api/admin/stats', adminOnly, (_req, res) => res.json(getStats(db)));

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

  // ---------- Built React app (production) ----------
  if (existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.sendFile(join(CLIENT_DIST, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    console.error(error);
    res.status(500).json({ error: 'Something went wrong' });
  });

  // ---------- Socket.IO ----------
  io.use((socket, next) => {
    const user = socket.handshake.auth?.token && verifyToken(socket.handshake.auth.token, config.jwtSecret);
    socket.data.user = user || null;
    next();
  });

  io.on('connection', (socket) => {
    const role = socket.data.user?.role;
    if (role === 'kitchen' || role === 'admin') socket.join('kitchen');

    socket.on('order:track', (code, ack) => {
      const valid = isValidCode(code) && getOrderByCode(db, code);
      if (valid) socket.join(`order:${code}`);
      if (typeof ack === 'function') ack({ ok: Boolean(valid) });
    });
  });

  return { app, httpServer, io, db };
}
