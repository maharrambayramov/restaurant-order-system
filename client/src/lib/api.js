import { DEMO } from './demo.js';
import { demoRequest } from './demoServer.js';

const TOKEN_KEY = 'staffToken';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

/** Small fetch wrapper: sends JSON, adds the staff token, throws readable errors. */
export async function api(path, { method = 'GET', body } = {}) {
  const token = tokenStore.get();
  // Demo build: answer from the in-browser copy of the API instead of the network.
  if (DEMO) return demoRequest(path, { method, body, token });

  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}
