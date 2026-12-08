import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSocket } from '../lib/socket.js';
import { STATUS_FLOW, STATUS_LABELS, formatPrice, formatTime } from '../lib/format.js';
import StatusBadge from '../components/StatusBadge.jsx';

const STATUS_TEXT = {
  pending: 'The kitchen has received your order.',
  preparing: 'Our cooks are preparing your food.',
  ready: 'Your order is ready! It is on its way to you.',
  served: 'Enjoy your meal! 🍽️',
  cancelled: 'This order was cancelled. Please ask our staff for help.',
};

const STEP_ICONS = { pending: '🧾', preparing: '👨‍🍳', ready: '🔔', served: '😋' };

export default function OrderPage() {
  const { code } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState(false);
  const [now, setNow] = useState(Date.now());
  const { socket, connected } = useSocket();

  useEffect(() => {
    api(`/orders/${code}`).then(setOrder).catch((err) => setError(err.message));
  }, [code]);

  // Join this order's room and update the page whenever the kitchen changes the status.
  useEffect(() => {
    if (!socket || !connected) return undefined;
    socket.emit('order:track', code);
    // Re-fetch after (re)connecting so no update is missed while offline.
    api(`/orders/${code}`).then(setOrder).catch(() => {});
    const onUpdate = (updated) => {
      if (updated.code !== code) return;
      setOrder(updated);
      setFlash(true);
    };
    socket.on('order:updated', onUpdate);
    return () => socket.off('order:updated', onUpdate);
  }, [socket, connected, code]);

  useEffect(() => {
    if (!flash) return undefined;
    const timer = setTimeout(() => setFlash(false), 1500);
    return () => clearTimeout(timer);
  }, [flash]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  if (error) {
    return (
      <div className="empty-state">
        <div className="empty-emoji" aria-hidden="true">🔍</div>
        <h1>{error}</h1>
        <Link to="/" className="button">Back to menu</Link>
      </div>
    );
  }
  if (!order) return <p className="empty">Loading order…</p>;

  const currentStep = STATUS_FLOW.indexOf(order.status);
  const readyAt = new Date(order.createdAt).getTime() + order.estMinutes * 60000;
  const minutesLeft = Math.max(0, Math.ceil((readyAt - now) / 60000));
  const eventAt = Object.fromEntries(order.events.map((event) => [event.status, event.at]));

  return (
    <div className="order-layout">
      <section className={`panel status-panel ${flash ? 'flash' : ''}`}>
        <div className="order-header">
          <div>
            <p className="muted">Order #{order.id} · code {order.code}</p>
            <h1>{STATUS_TEXT[order.status]}</h1>
          </div>
          <span className={`live ${connected ? 'on' : ''}`}>{connected ? 'Live' : 'Reconnecting…'}</span>
        </div>

        {order.status !== 'cancelled' && (
          <ol className="progress" style={{ '--step': currentStep }}>
            {STATUS_FLOW.map((status, index) => (
              <li key={status} className={index < currentStep ? 'done' : index === currentStep ? 'current' : ''}>
                <span className="progress-icon" aria-hidden="true">{STEP_ICONS[status]}</span>
                <span className="progress-label">{STATUS_LABELS[status]}</span>
                <span className="progress-time">{eventAt[status] ? formatTime(eventAt[status]) : ''}</span>
              </li>
            ))}
          </ol>
        )}

        {(order.status === 'pending' || order.status === 'preparing') && (
          <p className="eta">
            {minutesLeft > 0 ? <>Estimated ready in <strong>~{minutesLeft} min</strong></> : 'Almost there…'}
          </p>
        )}
      </section>

      <section className="panel">
        <h2>Order summary</h2>
        <p className="muted">
          {order.customerName} · {order.tableNumber ? `Table ${order.tableNumber}` : 'Take-away'} · {formatTime(order.createdAt)}
        </p>
        <ul className="summary-list">
          {order.items.map((item) => (
            <li key={`${item.menuItemId}-${item.name}`}>
              <span>{item.emoji} {item.quantity} × {item.name}</span>
              <span>{formatPrice(item.unitPriceCents * item.quantity)}</span>
            </li>
          ))}
        </ul>
        {order.note && <p className="note">📝 {order.note}</p>}
        <div className="cart-total">
          <span>Total</span>
          <strong>{formatPrice(order.totalCents)}</strong>
        </div>
        <p className="status-line">Status: <StatusBadge status={order.status} /></p>
      </section>
    </div>
  );
}
