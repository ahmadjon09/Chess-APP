# FARZIN — Chess Platform PWA

A mobile-first chess platform PWA built in **O'zbekcha**, **Русский**, and **English**, featuring a high-contrast Chess.com-inspired Dark/Light interface, smooth piece glide animations, acoustic wooden sound effects, real-time Socket.IO multiplayer, offline Web Worker AI, automatic offline game syncing, player search & rich portfolios, Wi-Fi/Hotspot QR WebRTC + Chrome Web Bluetooth P2P play, Glicko-2 rankings, coin economy, rectangular `≤150×150` avatar frames, username CSS effects, and an Admin console.

---

## 1. Key Capabilities

- **Online Multiplayer & Live Spectating:** Authoritative server-side `chess.js` rules, Glicko-2 rating engine, 45s disconnect grace period, live game spectator feed (`/watch`), and anti-cheat telemetry.
- **Player Search & Portfolios (`/players`, `/players/:username`):** Live username/display-name search, rank lookup, combined online & offline win/draw/loss statistics, SVG rating trajectory chart, outcome stacked bar breakdown, time-control & color distribution charts, and downloadable PGNs.
- **Persistent Offline Auth & Image Cache:** Login session, user profile, leaderboard avatars, and custom `≤150×150` frames are cached locally (`IndexedDB` + Service Worker `farzin-images-v1` CacheStorage) so signed-in players remain authenticated and see their avatars/frames offline.
- **Automatic Offline Game Sync:** Offline Bot, Wi-Fi QR P2P, Bluetooth P2P, and Pass & Play games are stored in `IndexedDB` and automatically synced (`POST /api/users/me/sync-offline`) with deduplication once connectivity returns.
- **Local Two-Device P2P:**
  - **Wi-Fi / Hotspot QR (WebRTC `RTCDataChannel`):** Serverless two-device play across iOS and Android over local Wi-Fi or hotspot using QR codes (`qrcode` + `BarcodeDetector` / `jsQR`).
  - **Bluetooth (Chrome Web Bluetooth GATT):** Available on desktop/Android Chrome to pair with a BLE GATT UART chess peer alongside Pass & Play.
- **Automatic SQL Schema Merge (`server/sqlAutoMerge.js`):** On every startup against PostgreSQL (e.g. Neon), compares tables, columns, and indexes against `schema.sql` and runs idempotent `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` migrations without wiping existing data.
- **Automated Hugging Face Spaces CI/CD (`.github/workflows/deploy-hf-space.yml`):** Validates `server/` and force-pushes `server/` (with `HF_SPACE_README.md` copied to `README.md` for the Gradio Space) to your Hugging Face Space using `HF_TOKEN` and `HF_SPACE_ID` on every push modifying `server/**`.

---

## 2. Project Structure

```text
├── .github/workflows/
│   └── deploy-hf-space.yml # Force-deploys server/ to HF Spaces on every server commit
├── server/
│   ├── package.json        # Express, Socket.IO, chess.js, pg, ioredis, zod, bcryptjs, google-auth-library
│   ├── app.py              # Gradio landing page and proxy to the Node backend
│   ├── packages.txt        # Node.js and npm for the Gradio Space
│   ├── requirements.txt    # Python dependencies for the Gradio Space
│   ├── Dockerfile          # Optional Docker deployment
│   ├── HF_SPACE_README.md  # Hugging Face Space Gradio metadata header (copied to README.md in CI)
│   ├── render.yaml         # Optional Render deployment blueprint
│   ├── schema.sql          # Full PostgreSQL DDL
│   ├── sqlAutoMerge.js     # Startup idempotent DDL + missing-column auto-merge runner
│   ├── .env.example        # Backend environment variables
│   └── server.js           # Express + Socket.IO authoritative chess backend
└── client/
    ├── package.json        # React 18, Vite 8, Tailwind, react-icons, chess.js, socket.io-client, qrcode, jsqr
    ├── scripts/prerender-seo.mjs  # Builds /uz/, /ru/, /about/ SEO snapshots, sitemap.xml & dist/sw.js precache list
    ├── public/
    │   ├── _headers, _redirects, assets/404.html, robots.txt
    │   ├── manifest.webmanifest, sw.js
    │   ├── icons/          # PWA icons
    │   ├── frames/         # 150x150 rectangular PNG avatar frames
    │   └── sounds/         # 9 physical wood-resonance .wav chess audio files
    └── src/
        ├── components/     # ChessBoard, PlayerBar, 5 SVG piece themes, PortfolioCharts, UserIdentity, modals
        ├── context/        # AuthContext (offline hydration + auto-sync), SettingsContext, SocketContext, ToastContext
        ├── i18n/           # O'zbekcha (uz), Русский (ru), English (en)
        ├── pages/          # Home, GameScreen, Watch, Leaderboard, Players (Search & Portfolio), Shop, Profile, Admin, About
        ├── utils/          # sound.ts, offlineDb.ts, api.ts, p2pWebRtc.ts, bluetoothP2p.ts, usernameEffects.ts
        └── workers/        # chessAi.worker.ts (offline iterative-deepening alpha-beta engine)
```

---

## 3. Running & Deploying

### Local Development
1. **Backend (`http://0.0.0.0:3001`):**
   ```bash
   cd server && npm install && npm start
   ```
   *(Runs out of the box with `.dev-store.json` + in-memory Redis fallback if `DATABASE_URL` / `REDIS_URL` are unset.)*

2. **Frontend (`http://0.0.0.0:5173`):**
   ```bash
   cd client && npm install && npm run dev
   ```

3. **Production Build (`client/dist`):**
   ```bash
   cd client && npm run typecheck && npm run build
   ```

### Hugging Face Spaces Deployment (GitHub Actions)
Add these secrets in GitHub repository **Settings → Secrets and variables → Actions**:
- `HF_TOKEN`: Hugging Face write access token
- `HF_SPACE_ID`: Target Space slug, e.g. `your-user/farzin-server`

The Space uses the **Gradio SDK** and supports ZeroGPU. Because the chess server has no GPU workload, a never-invoked `@spaces.GPU` compatibility marker is registered only to satisfy ZeroGPU startup; all chess work remains on CPU and no GPU task is launched. The `spaces` package sends the ZeroGPU startup report through its Gradio/FastAPI middleware. It also works on CPU hardware.

The landing page displays “In deployment”; the Node backend continues to serve `/api` and `/socket.io` through the Gradio app. Node dependencies are installed at startup.

In the Hugging Face Space **Settings → Variables & Secrets**, set:
- `DATABASE_URL` (e.g. Neon Postgres `-pooler` URI)
- `REDIS_URL` (optional Upstash Redis URI)
- `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`
- `CORS_ORIGINS` (comma-separated frontend URLs; both `https://chess.vebox.uz` and `https://chees.vebox.uz` are explicitly allowed as distinct origins, but only retain the domain(s) actually attached to Pages)
- `IMGBB_API_KEY` (optional ImgBB API key)

### Seeded Accounts for Testing
| Role | Email / Username | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@farzin.uz` / `admin_farzin` | `AdminChess2026!` |
| **Player 1** | `nodir@farzin.uz` / `nodir_uz` | `Farzin2026!` |
| **Player 2** | `madina@farzin.uz` / `samarkand_queen` | `Farzin2026!` |

### Cloudflare Pages deployment (static only)

Create a **Pages** project connected to this repository (not a Workers project). In the Pages build settings use root directory `client`, build command `npm run build`, and output directory `dist`. Pages Git integration publishes the build automatically; do not use `npx wrangler deploy` or a Worker. If using a separate direct-upload workflow instead, use `npx wrangler pages deploy dist --project-name <your-pages-project>` after building, not `wrangler deploy`.

Pages serves this React SPA directly, with no Pages Functions, Worker or Cloudflare proxy. `client/public/_redirects` is copied into `dist` and explicitly rewrites missing frontend paths (including `/shop` and `/shop/:itemId`) to `/index.html`, so BrowserRouter handles refreshes and direct links. Keep a root-level `404.html` out of the Pages output so it does not replace SPA fallback behavior. The frontend calls the fixed API origin `https://johny7d-chessapp.hf.space`; no Pages build-time environment variable is needed for it. `https://chess.vebox.uz` and `https://chees.vebox.uz` are distinct hostnames: both are accepted by the server CORS check, but the repo's SEO canonical URLs and sitemap still name `chess.vebox.uz`. Confirm which hostname is actually attached to Pages before changing DNS, canonical URLs, or sitemap values. For any other custom frontend origin, add its exact origin to `CORS_ORIGINS` in the Space. Production secrets such as JWT keys and database credentials must still be configured securely in the Space.

`client/wrangler.toml` configures a static Pages upload, not a Worker. Its `name` must match your existing Pages project name; update it if necessary. The API URL is public and is not a secret. Never store JWT secrets, database credentials, or private API keys in a client bundle or `wrangler.toml`; keep them in the Hugging Face Space secrets. Cross-origin browser requests omit cookies and use the existing access/refresh tokens, since the Hugging Face edge may reject credentialed CORS preflights. Refresh tokens are stored in browser localStorage, which is vulnerable to XSS; protect the frontend accordingly.

An existing **Workers** project/build must be replaced with a Pages project in the Cloudflare dashboard; changes in this repository cannot change the project type or its deployment command.

The Gradio Space listens on `GRADIO_SERVER_PORT` (default 7860), not `PORT`; ZeroGPU may reserve `PORT` for its own runtime.
