import { Link } from 'react-router-dom';
import { formatPrice, formatTime } from '../lib/format.js';

const STORAGE_KEY = 'myOrders';

/** Orders placed from this browser, so customers can come back to the tracking page. */
export function getMyOrders() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function saveMyOrder(order) {
  const entry = { code: order.code, id: order.id, totalCents: order.totalCents, createdAt: order.createdAt };
  const others = getMyOrders().filter((saved) => saved.code !== order.code);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([entry, ...others].slice(0, 20)));
}

export default function MyOrdersPage() {
  const orders = getMyOrders();

  if (orders.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-emoji" aria-hidden="true">🧾</div>
        <h1>No orders yet</h1>
        <p>Orders you place from this device will show up here.</p>
        <Link to="/" className="button">Order something</Link>
      </div>
    );
  }

  return (
    <section className="panel">
      <h1>My orders</h1>
      <ul className="order-list">
        {orders.map((order) => (
          <li key={order.code}>
            <Link to={`/order/${order.code}`}>
              <strong>Order #{order.id}</strong>
              <span className="muted">{formatTime(order.createdAt)}</span>
              <span>{formatPrice(order.totalCents)}</span>
              <span className="arrow" aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
