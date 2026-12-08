import { createContext, useContext, useMemo, useState } from 'react';
import { api, tokenStore } from '../lib/api.js';

const AuthContext = createContext(null);

/** Reads the user from the saved JWT (the server still checks it on every request). */
function userFromToken(token) {
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp * 1000 < Date.now()) return null;
    return { id: payload.sub, username: payload.username, role: payload.role };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => userFromToken(tokenStore.get()));

  const value = useMemo(
    () => ({
      user,
      async login(username, password) {
        const data = await api('/auth/login', { method: 'POST', body: { username, password } });
        tokenStore.set(data.token);
        setUser(data.user);
        return data.user;
      },
      logout() {
        tokenStore.clear();
        setUser(null);
      },
    }),
    [user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
