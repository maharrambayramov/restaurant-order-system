import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { createServer } from '../src/server.js';

const config = {
  dbFile: ':memory:',
  jwtSecret: 'test-secret',
  clientOrigin: '*',
  adminPassword: 'admin-pass',
  kitchenPassword: 'kitchen-pass',
};

let server;
let baseUrl;
let kitchenToken;
let adminToken;

async function api(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(baseUrl + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function login(username, password) {
  const { body } = await api('/api/auth/login', { method: 'POST', body: { username, password } });
  return body.token;
}

async function firstMenuItems() {
  const { body } = await api('/api/menu');
  return body.flatMap((category) => category.items);
}

before(async () => {
  server = createServer(config);
  await new Promise((resolve) => server.httpServer.listen(0, resolve));
  baseUrl = `http://localhost:${server.httpServer.address().port}`;
  kitchenToken = await login('kitchen', 'kitchen-pass');
  adminToken = await login('admin', 'admin-pass');
});

after(async () => {
  server.io.close();
  server.db.close();
});

describe('menu', () => {
  test('returns seeded categories with items', async () => {
    const { status, body } = await api('/api/menu');
    assert.equal(status, 200);
    assert.ok(body.length >= 5);
    assert.ok(body.every((category) => category.items.length > 0));
  });
});

describe('orders', () => {
  test('creates an order and calculates the total on the server', async () => {
    const [first, second] = await firstMenuItems();
    const { status, body } = await api('/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Aysel',
        tableNumber: 4,
        items: [
          { menuItemId: first.id, quantity: 2, priceCents: 1 },
          { menuItemId: second.id, quantity: 1 },
        ],
      },
    });
    assert.equal(status, 201);
    assert.equal(body.status, 'pending');
    assert.equal(body.totalCents, first.priceCents * 2 + second.priceCents);
    assert.match(body.code, /^[A-Z2-9]{8}$/);

    const tracked = await api(`/api/orders/${body.code}`);
    assert.equal(tracked.status, 200);
    assert.equal(tracked.body.items.length, 2);
  });

  test('rejects an empty cart and a missing name', async () => {
    const [item] = await firstMenuItems();
    const empty = await api('/api/orders', { method: 'POST', body: { customerName: 'A', items: [] } });
    assert.equal(empty.status, 400);
    const noName = await api('/api/orders', {
      method: 'POST',
      body: { customerName: ' ', items: [{ menuItemId: item.id, quantity: 1 }] },
    });
    assert.equal(noName.status, 400);
  });

  test('unknown tracking code returns 404', async () => {
    assert.equal((await api('/api/orders/ZZZZZZZZ')).status, 404);
  });
});

describe('kitchen', () => {
  test('requires login', async () => {
    assert.equal((await api('/api/kitchen/orders')).status, 401);
  });

  test('moves an order through the allowed statuses only', async () => {
    const [item] = await firstMenuItems();
    const { body: order } = await api('/api/orders', {
      method: 'POST',
      body: { customerName: 'Rauf', items: [{ menuItemId: item.id, quantity: 1 }] },
    });

    const skip = await api(`/api/orders/${order.id}/status`, {
      method: 'PATCH', token: kitchenToken, body: { status: 'served' },
    });
    assert.equal(skip.status, 409);

    for (const status of ['preparing', 'ready', 'served']) {
      const result = await api(`/api/orders/${order.id}/status`, {
        method: 'PATCH', token: kitchenToken, body: { status },
      });
      assert.equal(result.status, 200);
      assert.equal(result.body.status, status);
    }

    const { body: tracked } = await api(`/api/orders/${order.code}`);
    assert.deepEqual(tracked.events.map((event) => event.status), ['pending', 'preparing', 'ready', 'served']);
  });

  test('customer gets live status updates over Socket.IO', async () => {
    const [item] = await firstMenuItems();
    const { body: order } = await api('/api/orders', {
      method: 'POST',
      body: { customerName: 'Nigar', items: [{ menuItemId: item.id, quantity: 1 }] },
    });

    const socket = connect(baseUrl, { transports: ['websocket'] });
    try {
      const joined = await socket.timeout(2000).emitWithAck('order:track', order.code);
      assert.equal(joined.ok, true);

      const update = new Promise((resolve) => socket.once('order:updated', resolve));
      await api(`/api/orders/${order.id}/status`, {
        method: 'PATCH', token: kitchenToken, body: { status: 'preparing' },
      });
      const received = await update;
      assert.equal(received.code, order.code);
      assert.equal(received.status, 'preparing');
    } finally {
      socket.disconnect();
    }
  });
});

describe('admin', () => {
  test('kitchen staff cannot open admin endpoints', async () => {
    assert.equal((await api('/api/admin/stats', { token: kitchenToken })).status, 403);
  });

  test('admin can add, hide and delete a menu item', async () => {
    const { body: menu } = await api('/api/admin/menu', { token: adminToken });
    const categoryId = menu[0].id;

    const created = await api('/api/admin/menu-items', {
      method: 'POST', token: adminToken,
      body: { name: 'Test kebab', priceCents: 999, prepMinutes: 10, categoryId, emoji: '🍢' },
    });
    assert.equal(created.status, 201);

    const hidden = await api(`/api/admin/menu-items/${created.body.id}`, {
      method: 'PUT', token: adminToken,
      body: { ...created.body, available: false },
    });
    assert.equal(hidden.body.available, false);
    const publicItems = await firstMenuItems();
    assert.ok(!publicItems.some((item) => item.id === created.body.id));

    const removed = await api(`/api/admin/menu-items/${created.body.id}`, { method: 'DELETE', token: adminToken });
    assert.equal(removed.status, 204);
  });

  test('stats count today\'s orders', async () => {
    const { status, body } = await api('/api/admin/stats', { token: adminToken });
    assert.equal(status, 200);
    assert.ok(body.orders >= 3);
    assert.ok(body.revenueCents > 0);
    assert.equal(body.hourly.length, 24);
  });
});
