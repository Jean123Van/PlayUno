import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = Number.parseInt(env.VITE_CLIENT_PORT || '5173', 10);
  const host = env.VITE_CLIENT_HOST === 'false' ? false : true;
  const proxyTarget = env.VITE_DEV_PROXY_TARGET || 'http://localhost:3001';

  return {
    clearScreen: false,
    plugins: [react()],
    server: {
      host,
      port,
      cors: true,
      allowedHosts: ['.devtunnels.ms'],
      proxy: {
        '/socket.io': {
          target: proxyTarget,
          ws: true,
          changeOrigin: true,
        },
        '/health': {
          target: proxyTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
      host,
      port,
      cors: true,
    },
  };
});
