import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const target = (role) => location.state?.from || (role === 'admin' ? '/admin' : '/kitchen');

  if (user) return <Navigate to={target(user.role)} replace />;

  async function submit(event) {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      const loggedIn = await login(username, password);
      navigate(target(loggedIn.role), { replace: true });
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  }

  return (
    <form className="panel form login" onSubmit={submit}>
      <h1>Staff login</h1>
      <p className="muted">Kitchen staff and admins only.</p>
      <label>
        Username
        <input autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label>
        Password
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="alert">{error}</p>}
      <button type="submit" className="button wide" disabled={sending}>{sending ? 'Logging in…' : 'Log in'}</button>
      <div className="demo-hint">
        <strong>Demo accounts</strong>
        <span><code>kitchen</code> / <code>kitchen123</code> (kitchen panel)</span>
        <span><code>admin</code> / <code>admin123</code> (admin panel)</span>
      </div>
    </form>
  );
}
