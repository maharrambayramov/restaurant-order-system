# 🍢 Saffron House: Restaurant Ordering System

A full-stack restaurant ordering app. Guests order from their table and **watch the order status change live**. The kitchen gets new orders instantly on a kanban-style display, and the admin manages the menu and sees today's numbers in real time.

The frontend and backend are separate apps: **React** (Vite) for the frontend, **Node.js + Express + Socket.IO** for the backend, and **SQLite** for the database.

**Live demo:** [https://maharrambayramov.github.io/restaurant-order-system/](https://maharrambayramov.github.io/restaurant-order-system/)

> The live demo runs in **demo mode**: there is no backend on GitHub Pages, so the app uses an in-browser copy of the API. Menu, cart, orders, kitchen display and admin panel all work, data is saved in your browser (`localStorage`), and "real-time" updates travel between open tabs. Open the kitchen panel in one tab and the menu in another to see live updates. Staff logins: `kitchen` / `kitchen123`, `admin` / `admin123`. Use the **Reset** button next to the "Demo mode" badge to start over.

![Menu](docs/screenshots/01-menu.png)

## Features

**Guests**
- Menu with categories, search and live "sold out" updates
- Cart saved in the browser, with a quantity stepper
- Order with name, table number (or take-away) and a note for the kitchen
- **Live tracking page**: Received → Preparing → Ready → Served, with times and an estimated ready time
- "My orders" list to reopen the tracking page later

**Kitchen display** (`/kitchen`)
- New orders appear **instantly**, highlighted, with an optional sound
- Three columns: New / Preparing / Ready to serve, moved with one click
- Waiting timer on each ticket that turns red when an order is late
- Cancel button with confirmation

**Admin panel** (`/admin`)
- Dashboard: orders and revenue today, average order, orders by hour, best sellers and latest orders, all updating live
- Menu management: add, edit or delete dishes, and mark them sold out. Changes reach every open menu page immediately

**Under the hood**
- Prices are always calculated on the server. The client only sends item ids and quantities
- Order status changes follow a fixed flow (for example, `pending` cannot jump to `served`)
- Tracking uses a random 8-character code instead of the order id, so guests cannot look up other people's orders
- Staff log in with JWT tokens and roles (`kitchen`, `admin`). Passwords are hashed with `scrypt`
- Integration tests for the API and Socket.IO events

## Screenshots

| Cart | Live order tracking |
|---|---|
| ![Cart](docs/screenshots/02-cart.png) | ![Tracking](docs/screenshots/03-tracking.png) |

**Kitchen display.** The newest order is highlighted:

![Kitchen](docs/screenshots/04-kitchen.png)

**Admin dashboard**

![Admin dashboard](docs/screenshots/05-admin-dashboard.png)

| Menu management | Mobile |
|---|---|
| ![Admin menu](docs/screenshots/06-admin-menu.png) | ![Mobile](docs/screenshots/07-mobile-tracking.png) |

## How real-time works

```mermaid
sequenceDiagram
    participant G as Guest (React)
    participant S as Server (Express + Socket.IO)
    participant K as Kitchen (React)
    G->>S: POST /api/orders
    S-->>K: order:new  (room "kitchen")
    G->>S: socket order:track(code)
    K->>S: PATCH /api/orders/:id/status
    S-->>G: order:updated  (room "order:<code>")
    S-->>K: order:updated  (room "kitchen")
```

- Staff sockets send their JWT when they connect, and the server puts them in the `kitchen` room.
- A guest's socket joins `order:<code>` for the order it tracks.
- When the admin changes the menu, the server sends `menu:updated` to everyone.
- After a reconnect, pages load fresh data again, so no update is lost.

## Tech stack

| Part | Tools |
|---|---|
| Frontend | React 19, React Router 7, Vite, Socket.IO client, plain CSS (no UI library) |
| Backend | Node.js 22.13+, Express 5, Socket.IO 4, JSON Web Tokens |
| Database | SQLite through the built-in `node:sqlite` module (no native build step) |
| Testing | `node:test` with real HTTP and Socket.IO requests |

## Getting started

You need **Node.js 22.13 or newer**.

```bash
git clone https://github.com/maharrambayramov/restaurant-order-system.git
cd restaurant-order-system
npm run setup     # installs root, server and client packages
npm run dev       # API on :4000, React app on :5173
```

Open http://localhost:5173. The database file is created and filled with a sample menu the first time the server starts.

**Demo staff accounts**

| Role | Username | Password | Page |
|---|---|---|---|
| Kitchen | `kitchen` | `kitchen123` | `/kitchen` |
| Admin | `admin` | `admin123` | `/admin` (can also open the kitchen) |

Tip: open the menu, the kitchen display and an order tracking page in three windows side by side to see the real-time updates.

### Configuration

Copy `server/.env.example` to `server/.env` to change the defaults:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4000` | API port |
| `DB_FILE` | `data/restaurant.db` | SQLite file location |
| `JWT_SECRET` | dev value | Secret for login tokens. **Required** when `NODE_ENV=production` |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `ADMIN_PASSWORD` / `KITCHEN_PASSWORD` | `admin123` / `kitchen123` | Staff passwords, used when the database is first created |

### Production build

```bash
npm run build     # builds the React app into client/dist
npm start         # Express serves the API and the built app on one port
```

### Demo mode (no backend)

```bash
npm run dev:demo --prefix client     # demo mode on http://localhost:5173/restaurant-order-system/
npm run build:demo --prefix client   # static build for GitHub Pages into client/dist
```

`client/.env.demo` sets `VITE_DEMO=true`. In that mode:

- `client/src/lib/demoServer.js` answers the same `/api` routes in the browser, with the same validation, status rules, prices and stats as the server. The menu is seeded from `server/src/seedMenu.js`, the same data the real database starts with.
- Socket.IO is replaced by `BroadcastChannel` (with a `storage` event fallback), so a status change in the kitchen tab shows up in the customer's tab.
- The router switches to `HashRouter` (`#/kitchen`) because GitHub Pages has no server-side routing, and Vite's `base` becomes `/restaurant-order-system/`.

The normal `npm run dev` / `npm run build` still use the real API, and the demo code is left out of that bundle.

The live demo is the `gh-pages` branch, made from `npm run build:demo`.

### Tests

```bash
npm test
```

The tests cover menu loading, server-side totals, validation, status rules, roles and permissions, menu CRUD, statistics, and a live Socket.IO status update.

## API

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/menu` | public | Available dishes grouped by category |
| POST | `/api/orders` | public | Place an order `{ customerName, tableNumber?, note?, items: [{ menuItemId, quantity }] }` |
| GET | `/api/orders/:code` | public | Order details and status history for tracking |
| POST | `/api/auth/login` | public | Returns `{ token, user }` |
| GET | `/api/kitchen/orders` | kitchen, admin | Active orders |
| PATCH | `/api/orders/:id/status` | kitchen, admin | `{ status }` following `pending → preparing → ready → served` (or `cancelled`) |
| GET | `/api/admin/menu` | admin | Full menu, including sold-out dishes |
| POST / PUT / DELETE | `/api/admin/menu-items[/:id]` | admin | Manage dishes |
| GET | `/api/admin/stats` | admin | Today's dashboard numbers |

## Project structure

```
restaurant-order-system/
├── client/                 React app (Vite)
│   └── src/
│       ├── pages/          Menu, Cart, Order tracking, My orders, Login, Kitchen, Admin
│       ├── components/     Navbar, ProtectedRoute, StatusBadge
│       ├── context/        Cart and Auth state
│       └── lib/            API helper, Socket.IO hook, formatting, demo mode (demoServer.js)
├── server/                 Express + Socket.IO API
│   ├── src/
│   │   ├── server.js       Routes, Socket.IO rooms, static hosting
│   │   ├── db.js           Schema, seeding, transactions
│   │   ├── seedMenu.js     Starting menu (also used by the demo build)
│   │   ├── auth.js         Password hashing, JWT, role middleware
│   │   └── services/       Orders, menu and statistics logic
│   └── test/               API + real-time integration tests
└── docs/screenshots/
```

## Ideas for the next version

- Online payment and printed receipts
- QR code on each table that opens the menu with the table number filled in
- Dish photos uploaded from the admin panel
- GitHub Actions CI that runs the tests and the client build on every push
- Deploying the API (for example, Render or Railway) with PostgreSQL

## License

MIT © Maharram Bayramov
