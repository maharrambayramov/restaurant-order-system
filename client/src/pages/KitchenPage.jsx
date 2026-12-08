import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useSocket } from '../lib/socket.js';
import { formatTime, minutesSince } from '../lib/format.js';
import { useAuth } from '../context/AuthContext.jsx';

const COLUMNS = [
  { status: 'pending', title: 'New', next: 'preparing', action: 'Start cooking' },
  { status: 'preparing', title: 'Preparing', next: 'ready', action: 'Mark ready' },
  { status: 'ready', title: 'Ready to serve', next: 'served', action: 'Served' },
];
const ACTIVE = new Set(COLUMNS.map((column) => column.status));

/** Short "ding" made with the Web Audio API, so no sound file is needed. */
function playDing() {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.6);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.6);
  } catch {
    // Browsers may block audio until the user interacts with the page.
  }
}

export default function KitchenPage() {
  const { logout } = useAuth();
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const [fresh, setFresh] = useState(() => new Set());
  const [sound, setSound] = useState(true);
  const [now, setNow] = useState(Date.now());
  const { socket, connected } = useSocket({ withToken: true });
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const upsert = useCallback((order) => {
    setOrders((current) => {
      const others = current.filter((existing) => existing.id !== order.id);
      return ACTIVE.has(order.status) ? [...others, order].sort((a, b) => a.id - b.id) : others;
    });
  }, []);

  const load = useCallback(async () => {
    try {
      setOrders(await api('/kitchen/orders'));
      setError('');
    } catch (err) {
      if (err.status === 401) logout();
      setError(err.message);
    }
  }, [logout]);

  // Load on every (re)connect so the board is never out of date.
  useEffect(() => {
    if (connected) load();
  }, [connected, load]);

  useEffect(() => {
    if (!socket) return undefined;
    const onNew = (order) => {
      upsert(order);
      setFresh((current) => new Set(current).add(order.id));
      if (soundRef.current) playDing();
    };
    socket.on('order:new', onNew);
    socket.on('order:updated', upsert);
    return () => {
      socket.off('order:new', onNew);
      socket.off('order:updated', upsert);
    };
  }, [socket, upsert]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  async function move(order, status) {
    setBusy(order.id);
    setFresh((current) => {
      const next = new Set(current);
      next.delete(order.id);
      return next;
    });
    try {
      upsert(await api(`/orders/${order.id}/status`, { method: 'PATCH', body: { status } }));
    } catch (err) {
      setError(err.message);
      load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Kitchen display</h1>
          <p className="muted">New orders appear here instantly. Customers see every status change live.</p>
        </div>
        <div className="header-actions">
          <label className="toggle">
            <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Sound
          </label>
          <span className={`live ${connected ? 'on' : ''}`}>{connected ? 'Live' : 'Reconnecting…'}</span>
        </div>
      </div>
      {error && <p className="alert">{error}</p>}

      <div className="kanban">
        {COLUMNS.map((column) => {
          const columnOrders = orders.filter((order) => order.status === column.status);
          return (
            <section key={column.status} className={`kanban-column column-${column.status}`}>
              <h2>{column.title} <span className="count">{columnOrders.length}</span></h2>
              {columnOrders.length === 0 && <p className="muted column-empty">Nothing here</p>}
              {columnOrders.map((order) => {
                const waited = minutesSince(order.createdAt, now);
                const late = column.status !== 'ready' && waited > order.estMinutes;
                return (
                  <article key={order.id} className={`ticket ${fresh.has(order.id) ? 'fresh' : ''}`}>
                    <header>
                      <strong>#{order.id}</strong>
                      <span>{order.tableNumber ? `Table ${order.tableNumber}` : 'Take-away'}</span>
                      <span className={`timer ${late ? 'late' : ''}`} title={`Ordered at ${formatTime(order.createdAt)}`}>
                        {waited} min
                      </span>
                    </header>
                    <p className="muted">{order.customerName}</p>
                    <ul>
                      {order.items.map((item) => (
                        <li key={`${item.menuItemId}-${item.name}`}>
                          <span className="qty">{item.quantity}×</span> {item.emoji} {item.name}
                        </li>
                      ))}
                    </ul>
                    {order.note && <p className="note">📝 {order.note}</p>}
                    <div className="ticket-actions">
                      <button type="button" className="button small" disabled={busy === order.id} onClick={() => move(order, column.next)}>
                        {column.action}
                      </button>
                      {column.status !== 'ready' && (
                        <button
                          type="button"
                          className="button small ghost"
                          disabled={busy === order.id}
                          onClick={() => window.confirm(`Cancel order #${order.id}?`) && move(order, 'cancelled')}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}
