import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const API = 'http://localhost:4000';

export default defineConfig(({ mode }) => {
  // `npm run build:demo` / `npm run dev:demo` load .env.demo (VITE_DEMO=true):
  // no backend, data in localStorage, served from GitHub Pages under /restaurant-order-system/.
  const demo = loadEnv(mode, process.cwd(), 'VITE_').VITE_DEMO === 'true';

  return {
    base: demo ? '/restaurant-order-system/' : '/',
    plugins: [react()],
    server: {
      port: 5173,
      // The demo reuses the server's seed menu (../server/src/seedMenu.js).
      fs: { allow: ['..'] },
      proxy: demo ? undefined : {
        '/api': API,
        '/socket.io': { target: API, ws: true },
      },
    },
  };
});
