import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig({
  plugins: [basicSsl()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        controller: resolve(__dirname, 'controller.html'),
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    // Proxy WebSocket connections through Vite so everything goes over HTTPS
    proxy: {
      '/room': {
        target: 'ws://localhost:8081',
        ws: true,
      },
    },
  },
});
