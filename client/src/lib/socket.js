import { io } from 'socket.io-client';
import { useEffect, useState } from 'react';
import { tokenStore } from './api.js';

/**
 * Opens a Socket.IO connection for the lifetime of a component.
 * Staff pages send their token so the server puts them in the "kitchen" room.
 */
export function useSocket({ withToken = false } = {}) {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const instance = io({ auth: withToken ? { token: tokenStore.get() } : {} });
    instance.on('connect', () => setConnected(true));
    instance.on('disconnect', () => setConnected(false));
    setSocket(instance);
    return () => {
      instance.disconnect();
    };
  }, [withToken]);

  return { socket, connected };
}
