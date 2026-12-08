import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSocket } from '../lib/socket.js';
import { formatPrice, formatTime } from '../lib/format.js';
import { useAuth } from '../context/AuthContext.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const EMPTY_ITEM = { name: '', description: '', price: '', prepMinutes: 10, emoji: '🍽️', categoryId: '', available: true };

export default function AdminPage() {
  const [tab, setTab] = useState('dashboard');
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Admin panel</h1>
          <p className="muted">Today&apos;s numbers update live as orders come in.</p>
        </div>
        <div className="tabs" role="tablist">
          <button type="button" className={`chip ${tab === 'dashboard' ? 'active' : ''}`} onClick={() => setTab('dashboard')}>Dashboard</button>
          <button type="button" className={`chip ${tab === 'menu' ? 'active' : ''}`} onClick={() => setTab('menu')}>Menu</button>
        </div>
      </div>
      {tab === 'dashboard' ? <Dashboard /> : <MenuManager />}
    </>
  );
}

function useAdminRequest() {
  const { logout } = useAuth();
  return useCallback(async (path, options) => {
    try {
      return await api(path, options);
    } catch (err) {
      if (err.status === 401) logout();
      throw err;
    }
  }, [logout]);
}

function Dashboard() {
  const request = useAdminRequest();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const { socket, connected } = useSocket({ withToken: true });

  const load = useCallback(() => {
    request('/admin/stats').then(setStats).catch((err) => setError(err.message));
  }, [request]);

  useEffect(() => {
    if (connected) load();
  }, [connected, load]);

  useEffect(() => {
    if (!socket) return undefined;
    socket.on('order:new', load);
    socket.on('order:updated', load);
    return () => {
      socket.off('order:new', load);
      socket.off('order:updated', load);
    };
  }, [socket, load]);

  if (error) return <p className="alert">{error}</p>;
  if (!stats) return <p className="empty">Loading…</p>;

  const maxHourly = Math.max(1, ...stats.hourly.map((hour) => hour.orders));
  const active = (stats.byStatus.pending || 0) + (stats.byStatus.preparing || 0) + (stats.byStatus.ready || 0);

  return (
    <>
      <div className="stat-grid">
        <div className="stat"><span>Orders today</span><strong>{stats.orders}</strong></div>
        <div className="stat"><span>Revenue today</span><strong>{formatPrice(stats.revenueCents)}</strong></div>
        <div className="stat"><span>Average order</span><strong>{formatPrice(stats.averageCents)}</strong></div>
        <div className="stat"><span>In the kitchen now</span><strong>{active}</strong></div>
      </div>

      <div className="admin-grid">
        <section className="panel">
          <h2>Orders by hour <span className="muted small-text">(UTC)</span></h2>
          <div className="bars">
            {stats.hourly.map((hour) => (
              <div key={hour.hour} className="bar" title={`${hour.hour}:00 · ${hour.orders} orders`}>
                <div className="bar-fill" style={{ height: `${(hour.orders / maxHourly) * 100}%` }} />
                <span>{hour.hour % 3 === 0 ? hour.hour : ''}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2>Best sellers today</h2>
          {stats.topItems.length === 0 && <p className="muted">No orders yet today.</p>}
          <ol className="top-list">
            {stats.topItems.map((item) => (
              <li key={item.name}>
                <span>{item.emoji} {item.name}</span>
                <span className="muted">{item.quantity} sold · {formatPrice(item.revenueCents)}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="panel">
        <h2>Latest orders</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>#</th><th>Time</th><th>Customer</th><th>Table</th><th>Total</th><th>Status</th></tr>
            </thead>
            <tbody>
              {stats.recent.map((order) => (
                <tr key={order.id}>
                  <td><Link to={`/order/${order.code}`}>#{order.id}</Link></td>
                  <td>{formatTime(order.createdAt)}</td>
                  <td>{order.customerName}</td>
                  <td>{order.tableNumber ?? '—'}</td>
                  <td>{formatPrice(order.totalCents)}</td>
                  <td><StatusBadge status={order.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function MenuManager() {
  const request = useAdminRequest();
  const [menu, setMenu] = useState([]);
  const [editing, setEditing] = useState(null); // null | item form values
  const [error, setError] = useState('');

  const load = useCallback(() => {
    request('/admin/menu').then(setMenu).catch((err) => setError(err.message));
  }, [request]);

  useEffect(load, [load]);

  async function save(event) {
    event.preventDefault();
    setError('');
    const body = {
      ...editing,
      priceCents: Math.round(Number(editing.price) * 100),
      prepMinutes: Number(editing.prepMinutes),
      categoryId: Number(editing.categoryId),
    };
    try {
      if (editing.id) await request(`/admin/menu-items/${editing.id}`, { method: 'PUT', body });
      else await request('/admin/menu-items', { method: 'POST', body });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggle(item) {
    try {
      await request(`/admin/menu-items/${item.id}`, { method: 'PUT', body: { ...item, available: !item.available } });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete "${item.name}" from the menu?`)) return;
    try {
      await request(`/admin/menu-items/${item.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const edit = (item) => setEditing({ ...item, price: (item.priceCents / 100).toFixed(2) });
  const field = (name) => (event) => {
    const { type, checked, value } = event.target;
    setEditing({ ...editing, [name]: type === 'checkbox' ? checked : value });
  };

  return (
    <>
      {error && <p className="alert">{error}</p>}
      <div className="menu-admin-header">
        <p className="muted">Changes appear on every customer&apos;s menu instantly. Sold-out items are hidden from customers.</p>
        <button type="button" className="button" onClick={() => setEditing({ ...EMPTY_ITEM, categoryId: menu[0]?.id ?? '' })}>
          + Add dish
        </button>
      </div>

      {editing && (
        <form className="panel form item-form" onSubmit={save}>
          <h2>{editing.id ? `Edit ${editing.name}` : 'New dish'}</h2>
          <div className="form-row">
            <label className="emoji-field">Icon<input value={editing.emoji} onChange={field('emoji')} maxLength={8} /></label>
            <label className="grow">Name<input required value={editing.name} onChange={field('name')} maxLength={80} /></label>
          </div>
          <label>Description<textarea rows={2} value={editing.description} onChange={field('description')} maxLength={300} /></label>
          <div className="form-row">
            <label>Category
              <select value={editing.categoryId} onChange={field('categoryId')}>
                {menu.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <label>Price (₼)<input required type="number" min="0" step="0.01" value={editing.price} onChange={field('price')} /></label>
            <label>Prep time (min)<input required type="number" min="1" max="120" value={editing.prepMinutes} onChange={field('prepMinutes')} /></label>
          </div>
          <label className="toggle"><input type="checkbox" checked={editing.available} onChange={field('available')} /> Available</label>
          <div className="ticket-actions">
            <button type="submit" className="button">Save</button>
            <button type="button" className="button ghost" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      )}

      {menu.map((category) => (
        <section key={category.id} className="panel">
          <h2>{category.name}</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th /><th>Dish</th><th>Price</th><th>Prep</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {category.items.map((item) => (
                  <tr key={item.id} className={item.available ? '' : 'unavailable'}>
                    <td className="emoji-cell">{item.emoji}</td>
                    <td><strong>{item.name}</strong><br /><span className="muted small-text">{item.description}</span></td>
                    <td>{formatPrice(item.priceCents)}</td>
                    <td>{item.prepMinutes} min</td>
                    <td>
                      <button type="button" className={`pill ${item.available ? 'pill-on' : 'pill-off'}`} onClick={() => toggle(item)}>
                        {item.available ? 'Available' : 'Sold out'}
                      </button>
                    </td>
                    <td className="row-actions">
                      <button type="button" className="link-button" onClick={() => edit(item)}>Edit</button>
                      <button type="button" className="link-button danger" onClick={() => remove(item)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}
