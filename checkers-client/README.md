# FARZIN Shashka client

Independent Russian draughts (8×8) web client using the existing FARZIN server.
This is a standalone Vite app with its own source, assets, dependencies and build.
Its initial UI and shop implementation were adapted from the chess client to
retain the same appearance and behavior. Both apps use the same server, not the
same frontend source; changes to one UI do not automatically update the other.

## Run locally

```sh
npm ci --prefix server
npm ci --prefix client
npm ci --prefix checkers-client
npm --prefix server run dev          # API + both game protocols on :3001
npm --prefix client run dev          # Chess on :5173
npm --prefix checkers-client run dev # Draughts on :5174
```

Both Vite servers proxy `/api` and `/socket.io` to the same backend. Never put a
sandbox localhost URL in browser-facing API configuration.

## Build / deploy

```sh
npm --prefix client run build               # client/dist (chess)
npm --prefix checkers-client run build      # checkers-client/dist (draughts)
```

### Cloudflare Pages (Git integration)

The frontend builds from `checkers-client/` alone; the running application must
still connect to the existing server.

Recommended Pages project settings:

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Root directory | `checkers-client` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variable | `NODE_VERSION=22` |
| Environment variable | `VITE_API_BASE=https://your-existing-backend` |

Alternatively, with Root directory left at the repository root, use
`npm --prefix checkers-client run build` and output `checkers-client/dist`.
Pages uses its built-in SPA fallback (no `404.html`). We deliberately do **not**
emit `/* /index.html 200` in `_redirects`: Workers Static Assets rejects that
rule with API error 100324 (infinite redirect loop).

### Cloudflare Workers Static Assets (your current deployment log)

The `/workers/scripts/checkers-client/versions` URL means this is a **Workers**
deployment, not Pages. Both are supported now. In the existing Workers project:

- Root directory: `checkers-client`
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Keep `wrangler.json` checked in; it serves `./dist` with native
  `not_found_handling: single-page-application`. No Worker script is needed.
- Set backend `CORS_ORIGINS` to your exact deployed `https://…workers.dev`
  origin (and custom domain if used), then restart/redeploy the backend. Workers
  origins are not broadly allowlisted; Pages origins already are.
- Set frontend `VITE_API_BASE` to that same backend origin before building.

For a repository-root build/deploy use `npm --prefix checkers-client run build`
and `cd checkers-client && npx wrangler deploy` so asset paths resolve correctly.

If a deploy still reads an old `_redirects`, clear Cloudflare's build output
cache and rebuild the updated commit. Verification fails if `_redirects` returns.

The project has its own lockfile and build dependencies. Use `npm ci` before a
local build. All `VITE_*` settings are build-time variables: changing them
requires redeploying the client. For local/offline play the rules are copied in
`src/rules/`; update both copies when changing `server/checkersRules.cjs` and
run `node --test tests/checkers-rules-sync.test.cjs` from the repository root.
The server remains authoritative for online moves.

If the static page loads but login/online play fails, check that the backend is
reachable and `CORS_ORIGINS` includes the deployed custom domain. The server
also accepts `*.pages.dev`, including Cloudflare branch preview subdomains.
No Cloudflare deployment was performed from this session; the actual deployment
log is needed to diagnose any additional account/project-specific error.

Deploy each output separately, with SPA fallback to `/index.html`. The common
server accepts `http://checkers.vebox.uz` and `https://checkers.vebox.uz` by
default; add any other deployed client origins to `CORS_ORIGINS`. Set
`VITE_API_BASE` to the **same** backend origin for both builds. Optional
`VITE_CHESS_URL` / `VITE_CHECKERS_URL` expose a product-switch link in navigation.
For example, build using:

```sh
VITE_API_BASE=https://api.example.com VITE_CHESS_URL=https://chess.example.com npm --prefix checkers-client run build
VITE_API_BASE=https://api.example.com VITE_CHECKERS_URL=https://checkers.example.com npm --prefix client run build
```

There is one user/password, coin balance, inventory and shop in one database.
This is shared identity, **not cross-domain single sign-on**: the user signs in
on each client origin. Tokens are not copied through URLs or exposed between
origins. Google sign-in also needs both authorized client origins configured.

## Included

- Server-authoritative Russian moves: forced captures (choice of sequence, not
  maximum capture), backward man captures, flying kings, multi-jumps, immediate
  crowning during jumps and captured-piece blocking until the sequence ends.
- Online authenticated matchmaking and 2-minute room invitation codes.
- 5+0 server clocks, 60-second White first-move deadline; Black starts counting
  immediately after White moves. Disconnections do not stop clocks.
- Resign, offer/accept draw, no-move loss, repetition and 15-move king non-progress
  draws. Specialized tournament endgame draw adjudications are not implemented.
- Local two-player and bounded-search bot (no invented Elo claim).
- Shared board palettes, themes, frames, profile cosmetics, background and shop.
- Completed online game history and move-by-move review. Archives are stored in
  PostgreSQL `checkers_games`, or the existing JSON dev store without Postgres.
- Independent `checkers:*` socket events; no changes to chess ELO/rewards.

## Current boundaries

Online draughts is explicitly **unrated and awards no coins**. Chess ranking,
lessons and Stockfish analysis do not apply to draughts and are not advertised
as draughts features. Shared profile/player pages still show the user's chess
portfolio; draughts history is on its own home page. Local/bot games are not
synced to online archives. Live draughts rooms are process-local; completed
archives survive restarts, but active games do not yet have restart recovery.
Bot/local play works without networking after loading the app; offline reload
PWA caching and two-device offline P2P are not yet included for this client.
This initial client does not claim full feature parity with the chess product.
