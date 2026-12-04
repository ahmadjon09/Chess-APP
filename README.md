# FARZIN - Chess Platform PWA

A mobile-first chess platform PWA built in **O'zbekcha**, **Русский**, and **English**, featuring a high-contrast Chess.com-inspired Dark/Light interface, smooth piece glide animations, acoustic wooden sound effects, real-time Socket.IO multiplayer, offline Web Worker AI, automatic offline game syncing, player search & rich portfolios, Wi-Fi/Hotspot QR WebRTC + Chrome Web Bluetooth P2P play, Glicko-2 rankings, coin economy, rectangular `≤150×150` avatar frames, username CSS effects, and an Admin console.

---

## 1. Key Capabilities

- **Online Multiplayer & Live Spectating:** Authoritative server-side `chess.js` rules, Glicko-2 rating engine, 45s disconnect grace period, live game spectator feed (`/watch`), and anti-cheat telemetry.
- **Player Search & Portfolios (`/players`, `/players/:username`):** Live username/display-name search, rank lookup, combined online & offline win/draw/loss statistics, SVG rating trajectory chart, outcome stacked bar breakdown, time-control & color distribution charts, and downloadable PGNs.
- **Persistent Offline Auth & Image Cache:** Login session, user profile, leaderboard avatars, and custom frames are cached locally (`IndexedDB` + Service Worker `farzin-images-v1` CacheStorage) so signed-in players remain authenticated and see their avatars/frames offline.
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
    │   ├── _headers, assets/404.html, robots.txt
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

### Cloudflare Workers Static Assets / Pages deployment

Connect this repository to Cloudflare Workers (with Builds enabled) using root directory `client`, build command `npm run build`, and deploy command `npx wrangler deploy`.

`client/wrangler.toml` configures Cloudflare Workers Static Assets (`[assets]` pointing to `./dist` with `not_found_handling = "single-page-application"`). Because `not_found_handling = "single-page-application"` handles BrowserRouter SPA deep links (including `/game/:id`, `/shop`, and `/shop/:itemId`) directly, `client/public/_redirects` is intentionally omitted to avoid Workers `[code: 100324]` redirect loop errors. If deploying via Cloudflare Pages instead (`npx wrangler pages deploy dist --project-name <your-pages-project>`), keeping a root-level `404.html` out of `dist/` provides the same automatic SPA fallback to `/index.html`.

By default the production frontend calls `https://johny7d-chessapp.hf.space`; set `VITE_API_BASE` at build time to use another API origin. `https://chess.vebox.uz` and `https://chees.vebox.uz` are distinct hostnames: both are accepted by the server CORS check, but the repo's SEO canonical URLs and sitemap still name `chess.vebox.uz`. Confirm which hostname is actually attached to Cloudflare before changing DNS, canonical URLs, or sitemap values. For any other custom frontend origin, add its exact origin to `CORS_ORIGINS` in the Space. Production secrets such as JWT keys and database credentials must still be configured securely in the Space. Never store JWT secrets, database credentials, or private API keys in a client bundle or `wrangler.toml`. Cross-origin browser requests omit cookies and use the existing access/refresh tokens, since the Hugging Face edge may reject credentialed CORS preflights. Refresh tokens are stored in browser localStorage, which is vulnerable to XSS; protect the frontend accordingly.

The Gradio Space listens on `GRADIO_SERVER_PORT` (default 7860), not `PORT`; ZeroGPU may reserve `PORT` for its own runtime.

### Performance diagnostics and deployment limits

Set `PERF_LOG=1` temporarily on the Node server to log HTTP response and Socket.IO
handler duration without request payloads or credentials. These are server-side
wall times (including awaited I/O), not end-to-end network latency; compare them
with browser network timings under representative load before attributing a
bottleneck. Disable logging after measurement. Socket game updates already use
`game:<id>` rooms, and reconnect rejoins to receive a fresh authoritative state.
The client tries WebSocket first and retains polling for networks/proxies that
block upgrades. PostgreSQL uses a connection pool; Redis is optional, but game
state and matchmaking are still authoritative in process memory, so the Redis
mirror alone does **not** enable multi-instance failover.

Cloudflare Pages `_headers` caches hashed assets while keeping the service
worker fresh. For an external API origin, enable the Cloudflare proxy and
WebSockets in the zone dashboard and bypass caching for `/api/*` and
`/socket.io/*`, especially authenticated responses. Cloudflare settings cannot
be verified or changed from this repository. Do not cache private API data at
the edge. The avatar editor outputs a cropped, resized static image; animated
GIF/APNG uploads are flattened to the displayed frame.

The account registration and username-update SQL uses explicitly typed parameters:
without them PostgreSQL rejects the shared username parameter with `42P08`.
Run the regression suite with `cd server && npm ci && node --test tests/*.test.cjs tests/*.test.mjs`.
The tests use PGlite (development only) for PostgreSQL SQL semantics and an
isolated local server for Socket.IO move/reconnect coverage. HTTP compression is
negotiated when directly connected to Node; the Hugging Face Python proxy asks
its upstream for identity encoding, so compression there depends on the edge.

### Optional CDN-backed avatar variants

For new cropped profile avatars, configure all of `S3_ENDPOINT`, `S3_BUCKET`,
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_PUBLIC_BASE_URL` on the
server (see `server/.env.example`). An R2 S3 endpoint plus a publicly readable,
Cloudflare-proxied custom domain can be used. The server generates 96, 256 and
512 pixel WebP variants with immutable cache headers and stores the original
variant URL on the profile; the client uses `srcset`. Existing URLs continue to
work. Bucket policy, DNS, custom-domain routing, WebSocket settings, CORS and
CDN cache rules must be configured and verified in your Cloudflare account.
Without these settings, uploads retain the existing ImgBB/database fallback;
Space-local disk is not durable and should not be used as an object store.

In Vite development `/api` and `/socket.io` are proxied to the local Node
server; the browser does not connect to localhost itself. Set `VITE_API_BASE`
at build time to override the production API origin if needed.

### Completed-game review

Archived online games are reviewed at `/game/:id/review`; portfolio replays
also support synced offline games. The server queues a bounded two-ply material
analysis in one worker thread after an online game is saved, and caches its
versioned result in `game_analysis` (or the local JSON dev store). It waits
while a live game is active, and a new live game interrupts and requeues the
worker. `?` is a *possible* mistake, and `!!` denotes a checkmate from a
substantial material deficit; neither is a Stockfish or chess.com evaluation.
Only the first 160 plies are analyzed; a per-position time budget may also
leave moves unannotated. Offline portfolio games do not receive server analysis.

### Redis restart checkpoints (single writer only)

`REDIS_RECOVERY=1` and `REDIS_URL` opt in to private, two-hour active-game
checkpoints. After a sequential restart a participant can restore a checkpoint
by game ID; the saved PGN is validated against the FEN and both players get a
fresh reconnect grace period. Clocks are restored to the most recent snapshot,
so an uncheckpointed interval can be lost. Redis writes are best-effort and a
sudden failure may lose the most recent accepted event. An already completed
SQL game cannot be reactivated. Checkpoints include guest identity, so Redis
must be private and access-controlled.

This is **not multi-server failover**: never enable it with concurrent game
writers. Matchmaking and presence are not durably recovered, and distributed
locking/fencing, a Socket.IO adapter, transactional game finalization and
multi-node fault tests are required before running more than one writer.
Regression testing with an isolated Redis server: `cd server &&
REDIS_TEST_URL=redis://127.0.0.1:6379 node --test tests/redis-recovery.test.cjs`.

### QR sign-in and password changes

On the new device choose QR sign-in. Scan with the camera of a device that is
already signed in to this site, review the warning and explicitly approve it.
The QR expires after two minutes and can be used only once; the requesting
device holds a separate secret. Only approve a code generated on a device you
are signing in to. Requests are kept in one server process: a restart invalidates
them, and multi-instance deployments need shared atomic storage and routing.
Test QR login on two real devices over HTTPS before deployment.

Profile editing is at `/profile/edit`. Password changes require the current
password, revoke existing refresh tokens, and create a new session. Existing
access tokens may remain valid until they expire (15 minutes); already-connected
sockets are not immediately disconnected. Accounts created only with Google
have no local password to change and should continue to use Google sign-in.
Admin frame and animated GIF uploads retain the 5 MB limit and format checks,
but no longer require a particular image width or height.

### Server game review (Stockfish)

Completed archived online games are reviewed by Stockfish.js 18 lite single-threaded via UCI, in a separate process (the npm package is installed with the server). One job runs per server instance and is stopped/requeued when a live game starts; the queue is bounded, so a continuously busy server may delay review. The first 160 plies are analyzed with a 65 ms search budget per candidate (the best move and, if different, the actual move). These shallow, resource-limited evaluations and our centipawn-based classifications are estimates, **not** Chess.com ratings or proprietary Game Review labels. Cached older heuristic analyses are refreshed on demand. No game moves are sent to a third-party analysis service.

Stockfish.js is GPL-3.0: https://github.com/nmrugg/stockfish.js/tree/93c994592dcf3b4b21052ab925e9b534df9c0918 (source and license for the pinned npm package); it is based on Stockfish, https://github.com/official-stockfish/Stockfish. The exact npm package/version and its integrity are pinned in `server/package-lock.json`. If distributing the binary or a modified engine, comply with GPLv3, including providing the applicable license and corresponding source. The package includes multiple engine variants and is large; only its lite single-threaded variant is used at runtime.

### Monthly league badges

Each user's badge is computed from completed **rated online** games in the current UTC calendar month: win = 3 points, draw = 1, loss = 0. Bronze starts at 0, Silver at 5, Gold at 15, Ruby at 30, and Diamond at 50. Points reset automatically at 00:00 UTC on the first of the month; the normal Elo/Glicko rating does not reset. The existing weekly/monthly leaderboard rankings use their separate rolling 7/30-day composite, not league points. Badge values are cached per server process for up to 60 seconds and leaderboard lists for up to 30 seconds. In local JSON development mode only the most recent 2,000 games are retained, so old local game points can fall out of the calculation; PostgreSQL is the intended durable production store.

Admin user deletion is irreversible, requires typing the username, revokes account sessions and is refused for an active game. Historical games retain player names but the deleted user association is removed. Coin grants are logged and capped at PostgreSQL's signed 32-bit balance limit. Deletion/game-start coordination is process-local, as is the existing live-game store; multi-instance deployment requires shared coordination before relying on that safeguard across instances.

### Optional MongoDB analysis storage (partial rollout)

Set `MONGODB_URI` and optionally `MONGODB_DB` in the server environment to store new game analyses in MongoDB. Do not commit connection strings. Startup fails if MongoDB is configured but cannot connect or create its TTL index; without the environment variable the existing SQL/JSON analysis store remains in use. A cached legacy SQL/JSON analysis is copied to MongoDB on first access, without deleting the original. Mongo documents expire 30 days after the game's end time, and reads enforce the deadline independently of MongoDB's asynchronous TTL cleanup.

This does **not** yet move game history to MongoDB or delete old SQL/JSON/IndexedDB history or legacy analysis records. Do not treat this partial rollout as a 30-day retention policy. Safe deletion still needs to preserve monthly league aggregates and offline sync deduplication and needs a migration and integration test against an actual MongoDB instance.


## Two clients, one account and server

FARZIN now includes an independently built **Russian draughts (8×8)** client.
The existing `client/` remains chess; `checkers-client/` is a standalone
draughts frontend with its own sources and build. Its UI and shop were adapted
from the chess frontend for visual parity. Both use the same `server/`, accounts,
shop, coins and inventory. Draughts uses isolated game rules, events and history.

```sh
npm ci --prefix client
npm ci --prefix checkers-client
npm ci --prefix server
npm --prefix server run dev
# In separate terminals:
npm --prefix client run dev          # Chess :5173
npm --prefix checkers-client run dev # Draughts :5174
```

See [checkers-client/README.md](checkers-client/README.md) for deployment,
configuration, implemented modes and current feature-parity boundaries.


### Admin chess practice bot and reports

Admins can directly enable FARZIN Bot control for their own active test game
from the admin dashboard or game screen. No opponent approval is needed. The
bot controls/status are private to the owning admin; other players see only a
neutral test-game notice. Activation makes the game permanently unrated and disables coins
for both sides, even after the bot is switched off. Keep the admin game page
open for its automatic moves; manual play remains possible.

Five permanent managed account identities (`farzin_bot_easy`, `farzin_bot_strong`,
`farzin_bot_1000`, `farzin_bot_2000`, `farzin_bot_3000`)
are provisioned atomically at startup and repaired on bot-list access if missing,
with `bot: true` (Postgres `is_bot`). They have no login passwords. New bots start
enabled; an existing admin disable is preserved. If a human owns the usual name,
a numbered bot username is selected instead of taking over that account.
Enabled bots are offered on the chess home page and playable from their profile.
The ≈1000 profile uses Skill Level 3 / 400ms; ≈2000 uses UCI_LimitStrength
with UCI_Elo 2000 / 1000ms. The ≈3000 profile uses UCI_Elo 3000 / 1000ms. These labels are nominal, not calibrated human ratings.
They play server-side without an admin browser. Enabled bot identities show online
without a socket login, and direct player challenges immediately open a bot game.
A single bot identity can play multiple humans concurrently; engine search work
is bounded to two concurrent jobs and scheduled fairly across active games.
An individual human still plays only one active game at a time. Bot accounts have
no login password and cannot sign in. Admins can select or clear their frame in
**Admin → FARZIN Bots**, via the admin-only `/api/admin/bots/:id/frame` endpoint;
the selected frame is used for newly created games. This does not spend coins or
modify a human inventory. Server uptime is required for bots to play. Disabling stops new matches;
existing games finish normally. Bot games do not change either participant's
rating, ranked win/loss counters or coin balance. Bot identities are excluded
from ranking calculations. Existing human accounts with reserved-looking bot
names are never taken over.

The interface uses FARZIN Bot branding. Technical engine attribution stays here
and in the license documentation: Stockfish 18 lite, with bounded skill/search
settings (Easy skill 0 / 100ms; Strong skill 20 / 1000ms), not a 9999 Elo claim.

Player reports now accept live games as well as archives. `reports.game_id` is
an application-validated room UUID, not an archive-only foreign key, because
live games do not yet have rows in `games`. The API checks UUIDs, account
existence and participant ownership, and rate-limits submissions. The game UI
provides report categories and details, prevents repeat clicks and explains
when the opponent is a guest. Admin report links open live rooms, falling back
to archived review through the existing game route after completion.

### Bot profile management

Admin → FARZIN Bots → Manage offers display name, bio (up to 500 characters),
frame, shop avatar, effect, background and nominal strength. Selectors use the
shared searchable custom select with localized shop item names. Admin-only
`PATCH /api/admin/bots/:id` validates every cosmetic type, never edits passwords,
roles, reserved usernames or bot flags, and does not spend user coins. Cosmetic
and strength edits apply to new matches; running games keep their snapshots.
Profile bios for human accounts also accept up to 500 characters.

The in-game bot-practice banner is removed to preserve mobile board space;
admin autopilot is a compact ON/OFF button. Server-side unrated/no-reward rules,
archive attribution and public bot identity markers remain unchanged.
