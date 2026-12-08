import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { formatPrice } from '../lib/format.js';
import { useCart } from '../context/CartContext.jsx';
import { saveMyOrder } from './MyOrdersPage.jsx';

export default function CartPage() {
  const cart = useCart();
  const navigate = useNavigate();
  const [form, setForm] = useState({ customerName: localStorage.getItem('customerName') || '', tableNumber: '', note: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function placeOrder(event) {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      const order = await api('/orders', {
        method: 'POST',
        body: {
          ...form,
          items: cart.lines.map((line) => ({ menuItemId: line.id, quantity: line.quantity })),
        },
      });
      localStorage.setItem('customerName', form.customerName.trim());
      saveMyOrder(order);
      cart.clear();
      navigate(`/order/${order.code}`);
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  }

  if (cart.lines.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-emoji" aria-hidden="true">🛒</div>
        <h1>Your cart is empty</h1>
        <p>Add a few dishes from the menu first.</p>
        <Link to="/" className="button">Browse the menu</Link>
      </div>
    );
  }

  return (
    <div className="cart-layout">
      <section className="panel">
        <h1>Your cart</h1>
        <ul className="cart-list">
          {cart.lines.map((line) => (
            <li key={line.id}>
              <span className="cart-emoji" aria-hidden="true">{line.emoji}</span>
              <div className="cart-name">
                <strong>{line.name}</strong>
                <span className="muted">{formatPrice(line.priceCents)} each</span>
              </div>
              <div className="stepper">
                <button type="button" onClick={() => cart.setQuantity(line.id, line.quantity - 1)} aria-label="Remove one">−</button>
                <span>{line.quantity}</span>
                <button type="button" onClick={() => cart.setQuantity(line.id, line.quantity + 1)} aria-label="Add one">+</button>
              </div>
              <strong className="cart-line-total">{formatPrice(line.priceCents * line.quantity)}</strong>
            </li>
          ))}
        </ul>
        <div className="cart-total">
          <span>Total</span>
          <strong>{formatPrice(cart.totalCents)}</strong>
        </div>
      </section>

      <form className="panel form" onSubmit={placeOrder}>
        <h2>Order details</h2>
        <label>
          Your name
          <input required maxLength={60} value={form.customerName} onChange={update('customerName')} placeholder="e.g. Aysel" />
        </label>
        <label>
          Table number <span className="muted">(leave empty for take-away)</span>
          <input type="number" min={1} max={200} value={form.tableNumber} onChange={update('tableNumber')} placeholder="e.g. 7" />
        </label>
        <label>
          Note for the kitchen
          <textarea maxLength={300} rows={3} value={form.note} onChange={update('note')} placeholder="No onions, please…" />
        </label>
        {error && <p className="alert">{error}</p>}
        <button type="submit" className="button wide" disabled={sending}>
          {sending ? 'Sending…' : `Place order · ${formatPrice(cart.totalCents)}`}
        </button>
        <p className="muted small-text">The final price is calculated by the restaurant when the order is sent.</p>
      </form>
    </div>
  );
}
