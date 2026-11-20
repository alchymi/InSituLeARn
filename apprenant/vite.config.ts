import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// PocketBase target for the dev proxy. Overridable so e2e tests can point at an isolated instance.
const PB_PROXY_TARGET = process.env.PB_PROXY_TARGET || 'http://localhost:8092';

export default defineConfig({
  plugins: [react(), basicSsl()],
  server: {
    host: true,
    port: 8443,
    strictPort: true,
    // Proxy /api and /_ to PocketBase so apprenant (HTTPS) avoids mixed content
    // when running on the LAN against PocketBase (HTTP).
    proxy: {
      '/api': {
        target: PB_PROXY_TARGET,
        changeOrigin: true,
      },
      '/_': {
        target: PB_PROXY_TARGET,
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    exclude: ['mind-ar'],
  },
});
