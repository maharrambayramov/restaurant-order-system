import { Link, NavLink } from 'react-router-dom';
import { useCart } from '../context/CartContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { DEMO } from '../lib/demo.js';
import { resetDemoData } from '../lib/demoServer.js';

export default function Navbar() {
  const { count } = useCart();
  const { user, logout } = useAuth();

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand">
          <span aria-hidden="true">🍢</span> Saffron House
        </Link>
        {DEMO && (
          <span className="demo-badge" title="No backend: data is saved in this browser and shared between tabs.">
            Demo mode
            <button
              type="button"
              className="demo-reset"
              onClick={() => { if (window.confirm('Reset demo menu and orders?')) { resetDemoData(); window.location.reload(); } }}
            >
              Reset
            </button>
          </span>
        )}
        <nav className="nav-links">
          <NavLink to="/" end>Menu</NavLink>
          <NavLink to="/orders">My orders</NavLink>
          <NavLink to="/cart" className="cart-link">
            Cart{count > 0 && <span className="cart-count">{count}</span>}
          </NavLink>
          <span className="nav-divider" aria-hidden="true" />
          <NavLink to="/kitchen" className="staff-link">Kitchen</NavLink>
          <NavLink to="/admin" className="staff-link">Admin</NavLink>
          {user && (
            <button type="button" className="link-button" onClick={logout} title={`Logged in as ${user.username}`}>
              Log out
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
