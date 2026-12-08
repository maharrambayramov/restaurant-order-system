import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSocket } from '../lib/socket.js';
import { formatPrice } from '../lib/format.js';
import { useCart } from '../context/CartContext.jsx';

export default function MenuPage() {
  const [menu, setMenu] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState('all');
  const [search, setSearch] = useState('');
  const cart = useCart();
  const { socket } = useSocket();
  const { syncWithMenu } = cart;

  const loadMenu = useCallback(async () => {
    try {
      const data = await api('/menu');
      setMenu(data);
      setError('');
      syncWithMenu(data.flatMap((category) => category.items));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [syncWithMenu]);

  useEffect(() => {
    loadMenu();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When the admin changes the menu, every open menu page refreshes by itself.
  useEffect(() => {
    if (!socket) return undefined;
    socket.on('menu:updated', loadMenu);
    return () => socket.off('menu:updated', loadMenu);
  }, [socket, loadMenu]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return menu
      .filter((category) => activeCategory === 'all' || category.id === activeCategory)
      .map((category) => ({
        ...category,
        items: category.items.filter(
          (item) => !query || `${item.name} ${item.description}`.toLowerCase().includes(query),
        ),
      }))
      .filter((category) => category.items.length > 0);
  }, [menu, activeCategory, search]);

  return (
    <>
      <section className="hero">
        <div>
          <h1>Azerbaijani kitchen, ordered from your table</h1>
          <p>Pick your dishes, send the order to the kitchen and watch its status change live.</p>
        </div>
        {cart.count > 0 && (
          <Link to="/cart" className="button hero-button">
            View cart · {cart.count} · {formatPrice(cart.totalCents)}
          </Link>
        )}
      </section>

      <div className="toolbar">
        <div className="chips" role="tablist" aria-label="Categories">
          <button
            type="button"
            className={`chip ${activeCategory === 'all' ? 'active' : ''}`}
            onClick={() => setActiveCategory('all')}
          >
            All
          </button>
          {menu.map((category) => (
            <button
              type="button"
              key={category.id}
              className={`chip ${activeCategory === category.id ? 'active' : ''}`}
              onClick={() => setActiveCategory(category.id)}
            >
              {category.name}
            </button>
          ))}
        </div>
        <input
          className="search"
          type="search"
          placeholder="Search dishes…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search dishes"
        />
      </div>

      {loading && <p className="empty">Loading menu…</p>}
      {error && <p className="alert">Could not load the menu: {error}</p>}
      {!loading && !error && visible.length === 0 && <p className="empty">No dishes match your search.</p>}

      {visible.map((category) => (
        <section key={category.id} className="menu-section">
          <h2>{category.name}</h2>
          <div className="menu-grid">
            {category.items.map((item) => {
              const quantity = cart.quantityOf(item.id);
              return (
                <article key={item.id} className="menu-card">
                  <div className="menu-emoji" aria-hidden="true">{item.emoji}</div>
                  <div className="menu-body">
                    <div className="menu-title">
                      <h3>{item.name}</h3>
                      <span className="price">{formatPrice(item.priceCents)}</span>
                    </div>
                    <p>{item.description}</p>
                    <div className="menu-footer">
                      <span className="muted">⏱ ~{item.prepMinutes} min</span>
                      {quantity === 0 ? (
                        <button type="button" className="button small" onClick={() => cart.add(item)}>
                          Add
                        </button>
                      ) : (
                        <div className="stepper" aria-label={`${item.name} quantity`}>
                          <button type="button" onClick={() => cart.setQuantity(item.id, quantity - 1)} aria-label="Remove one">−</button>
                          <span>{quantity}</span>
                          <button type="button" onClick={() => cart.add(item)} aria-label="Add one">+</button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
