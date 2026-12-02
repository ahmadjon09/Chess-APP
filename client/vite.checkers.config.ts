import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import { fileURLToPath } from "node:url";
const client = fileURLToPath(new URL(".", import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL("../checkers-client", import.meta.url)),
  publicDir: `${client}public`,
  plugins: [
    {
      name: "shared-draughts-rules",
      enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/server/checkersRules.cjs"))
          return code.replace("module.exports =", "export");
      },
    },
    {
      name: "checkers-spa-fallback",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "_redirects",
          source: "/* /index.html 200\n",
        });
      },
    },
    react(),
  ],
  define: { "import.meta.env.VITE_GAME": JSON.stringify("checkers") },
  // Resolve Tailwind from shared client sources, not Cloudflare's cwd.
  css: { postcss: { plugins: [tailwindcss({ config: `${client}tailwind.config.js` }), autoprefixer()] } },
  resolve: {
    alias: {
      react: `${client}node_modules/react`,
      "react-dom": `${client}node_modules/react-dom`,
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5174,
    allowedHosts: true,
    fs: {
      // Share UI sources and the pure rules file, never server data/config.
      allow: [
        client,
        fileURLToPath(new URL("../checkers-client", import.meta.url)),
        fileURLToPath(new URL("../server/checkersRules.cjs", import.meta.url)),
      ],
    },
    proxy: {
      "/api": { target: "http://127.0.0.1:3001", changeOrigin: true },
      "/socket.io": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    commonjsOptions: { include: [/node_modules/, /checkersRules\.cjs$/] },
  },
  optimizeDeps: { include: ["react", "react-dom/client"] },
});
