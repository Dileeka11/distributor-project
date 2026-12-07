import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig(({ mode }) => ({
  // The live site runs under a sub-path (https://sourcecode.lk/web/kadurata-kuda/),
  // set by VITE_BASE_PATH in .env.production. Asset URLs, the router basename and
  // the API base all follow it through import.meta.env.BASE_URL. Dev stays at '/'.
  base: loadEnv(mode, process.cwd(), '').VITE_BASE_PATH || '/',
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  build: {
    // Split the rarely-changing libraries into their own cached chunks so an
    // app-code deploy doesn't force the browser to re-download them.
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('sweetalert2')) return 'sweetalert';
          if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react-vendor';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    open: true,
    // 8001, not 8000: other local Laravel projects (e.g. agency) serve on 8000,
    // and on Windows both servers bind the same port — requests then land on
    // the wrong app ("The route api/auth/login could not be found").
    proxy: {
      '/api': { target: 'http://127.0.0.1:8001', changeOrigin: true },
      '/sanctum': { target: 'http://127.0.0.1:8001', changeOrigin: true },
    },
  },
}));
