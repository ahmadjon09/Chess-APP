# Rust replacement — work in progress, NOT production-ready

Goal: replace Node with native Rust while leaving existing HTTP routes, request/
response shapes, Socket.IO events and acknowledgements, cookies/tokens, database
records, chess/draughts behavior and Gradio-facing private port contract unchanged.
This is not a redesign, Node proxy or an alternative public API.

## Actual implementation status

- Axum/Tokio HTTP entry point with graceful SIGINT/SIGTERM shutdown, bounded body
  size and request tracing. HOST/PORT supported (development default :3002).
- `/api/health` preserves the existing field names/types. DB/Redis values honestly
  say `not-connected`. Zero counters describe this incomplete process only.
- Russian draughts pure rules port, with 323 deterministic Node-reference cases:
  ordered legal moves, all outgoing transitions, notation and draw/win outcomes.
- Structurally complete GIF frame counting port and truncation tests.
- Source route/event inventory and CI drift checks. This inventory is not a full
  payload specification and does not mean those endpoints are implemented.
- Rust HTTP contract tests and Node-vs-Rust draughts fixture tests.
- Native JWT/bcrypt/SHA-256 primitives and refresh-cookie policy; deterministic
  Node token/password fixtures for credential compatibility. Blocking password
  work is dispatched off the async request executor.
- SQLx adapters for the existing users, refresh token and inventory tables,
  bounded pool, parameterized SQL, and transactional purchases. No DDL runs when
  creating the adapter. Disposable PostgreSQL integration test configured in CI.
- Native Glicko-2 port with 120 deterministic Node reference comparisons.

These modules are not yet wired into complete HTTP login/shop/game endpoints.
The SQLx adapters return internal SQL rows, NOT public user/profile payloads.

**Not done:** HTTP authentication/refresh/Google/QR, production store wiring, Redis/Mongo integration,
shop/inventory/uploads, account/admin/report APIs, Socket.IO/Engine.IO sessions,
matchmaking/challenges/friends/chat, chess clocks/rating application/archive, managed bots,
engine review and runtime draughts service. `/readyz` deliberately returns 503;
all unimplemented paths return 501, never fake success. Do not point clients or
Gradio at this process yet. Existing production Node/Gradio launch is unchanged.

The coding sandbox currently has no Rust/Cargo toolchain and cannot access the
Rust crate registry. Rust compilation/tests have NOT been run locally. CI installs
Rust and is configured to run them on GitHub (not yet executed for these unpushed changes). Check CI before treating even the implemented ports
as verified. Commit Cargo.lock after the first successful dependency resolution.

## Development

On a machine with Rust stable and crates.io access:

```sh
node server/rust/tools/inventory.cjs --check
node server/rust/tools/generate-parity.cjs --check
cargo test --manifest-path server/rust/Cargo.toml
HOST=0.0.0.0 PORT=3002 cargo run --manifest-path server/rust/Cargo.toml
```

Health is liveness, NOT readiness. No database migration is applied by this binary.
The current schema.sql is the database contract and must be reused, not replaced
with a newly designed account store. Password hashes, refresh token rotation,
rate limiting, CORS and admin authorization must retain existing semantics.

## Completion gate before replacing server.js

1. Add native persistent stores, auth and per-endpoint compatibility tests using
   the existing integration tests as the oracle; no password/account resets.
2. Implement Engine.IO v4/Socket.IO compatibility, including polling, upgrades,
   reconnects and exact acknowledgements; raw WebSocket alone is not compatible.
3. Port authoritative chess/draughts game services, clocks, rewards, managed bots
   and archives; run identical test sequences against both processes/databases.
4. Port remaining profile/shop/media/social/admin flows; check inventory coverage.
5. Load-test equivalent scenarios and compare latency/memory/CPU; no unmeasured
   speedup claim. Race, reconnect, process restart and reward idempotency tests
   are mandatory, not just requests-per-second benchmarks.
6. Only after parity passes, switch app.py's child command to the Rust release
   binary with the same private port. Keep Python Gradio SDK as the public Space
   app, preserving HTTP headers/cookies and WebSocket forwarding. Remove Node
   runtime code only after all consumers (including the client draughts rules
   import) have working replacements and the deployment rollback is defined.

## Deployment constraint clarification

The owner confirmed there are no real players yet and accepts migration downtime.
A parallel production rollout is therefore not required. This does not waive
functional completeness or validation: switch Gradio/deployment to the Rust binary
only when the full replacement builds and existing client flows pass. Do not call
this intermediate implementation production-ready or report benchmark gains.
