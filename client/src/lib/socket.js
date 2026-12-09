import { io } from 'socket.io-client';
import { useEffect, useState } from 'react';
import { tokenStore } from './api.js';
import { DEMO } from './demo.js';
import { createDemoSocket } from './demoServer.js';

/**
 * Opens a Socket.IO connection for the lifetime of a component.
 * Staff pages send their token so the server puts them in the "kitchen" room.
 */
export function useSocket({ withToken = false } = {}) {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (DEMO) {
      // Demo build: events come from other tabs via BroadcastChannel instead of a server.
      const instance = createDemoSocket();
      setSocket(instance);
      setConnected(true);
      return undefined;
    }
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
