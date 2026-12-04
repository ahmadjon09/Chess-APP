import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [{
    name: 'draughts-rules-esm',
    enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/rules/checkersRules.cjs')) return code.replace('module.exports =', 'export');
    },
  }, react()],
  define: { 'import.meta.env.VITE_GAME': JSON.stringify('checkers') },
  server: {
    host: '0.0.0.0', port: 5174, allowedHosts: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true },
      '/socket.io': { target: 'http://127.0.0.1:3001', changeOrigin: true, ws: true },
    },
  },
  build: { commonjsOptions: { include: [/node_modules/, /checkersRules\.cjs$/] } },
});
