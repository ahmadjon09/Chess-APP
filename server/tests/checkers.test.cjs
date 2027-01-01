"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  net = require("node:net");
const { spawn } = require("node:child_process");
const { io } = require("socket.io-client");
const event = (s, n) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${n}`)), 5000);
    s.once(n, (v) => {
      clearTimeout(t);
      resolve(v);
    });
  });
const ack = (s, n, d = {}) =>
  new Promise((resolve, reject) =>
    s
      .timeout(5000)
      .emit(`checkers:${n}`, d, (err, res) =>
        err ? reject(err) : resolve(res),
      ),
  );
test(
  "two clients share accounts/shop but draughts games use isolated authoritative protocol and history",
  { timeout: 30000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "farzin-checkers-")),
      root = path.resolve(__dirname, "..");
    for (const f of [
      "server.js",
      "accountSql.js",
      "sqlAutoMerge.js",
      "schema.sql",
      "gifUtils.js",
      "avatarStorage.js",
      "gameAnalysis.js",
      "mongoAnalysis.js",
      "chatStore.js",
      "checkersService.js",
      "checkersRules.cjs",
      "arenaEngine.js",
    ])
      fs.copyFileSync(path.join(root, f), path.join(dir, f));
    fs.symlinkSync(
      path.join(root, "node_modules"),
      path.join(dir, "node_modules"),
      "dir",
    );
    const portServer = net.createServer();
    await new Promise((r) => portServer.listen(0, "127.0.0.1", r));
    const port = portServer.address().port;
    await new Promise((r) => portServer.close(r));
    const child = spawn(process.execPath, [path.join(dir, "server.js")], {
      env: {
        ...process.env,
        NODE_ENV: "development",
        DATABASE_URL: "",
        REDIS_URL: "",
        MONGODB_URI: "",
        CORS_ORIGINS: "https://other.example",
        PORT: String(port),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const sockets = [];
    const http = async (url, method = "GET", body, token) => {
      const r = await fetch(`http://127.0.0.1:${port}${url}`, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: r.status, body: await r.json() };
    };
    try {
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("startup")), 15000);
        child.stdout.on("data", (d) => {
          if (String(d).includes("Listening on")) {
            clearTimeout(t);
            resolve();
          }
        });
        child.once("exit", (c) => {
          clearTimeout(t);
          reject(new Error(`exit ${c}`));
        });
      });
      // Both the API and Socket.IO polling must accept the exact checkers
      // origin, including when CORS_ORIGINS is explicitly configured.
      for (const origin of ["http://checkers.vebox.uz", "https://checkers.vebox.uz"]) {
        for (const [url, method] of [["/api/auth/login", "POST"], ["/socket.io/?EIO=4&transport=polling", "GET"]]) {
          const response = await fetch(`http://127.0.0.1:${port}${url}`, {
            method: "OPTIONS",
            headers: { Origin: origin, "Access-Control-Request-Method": method },
          });
          assert.ok(response.ok, `${origin} ${url}: ${response.status}`);
          assert.equal(response.headers.get("access-control-allow-origin"), origin);
          assert.equal(response.headers.get("access-control-allow-credentials"), "true");
        }
        const shop = await fetch(`http://127.0.0.1:${port}/api/shop`, { headers: { Origin: origin } });
        assert.equal(shop.headers.get("access-control-allow-origin"), origin);
      }
      for (const origin of ["https://checkers.vebox.uz.attacker.example", "https://other.vebox.uz"]) {
        for (const url of ["/api/shop", "/socket.io/?EIO=4&transport=polling"]) {
          const response = await fetch(`http://127.0.0.1:${port}${url}`, {
            method: "OPTIONS",
            headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
          });
          assert.notEqual(response.headers.get("access-control-allow-origin"), origin);
        }
      }
      const a = (
        await http("/api/auth/login", "POST", {
          identifier: "nodir_uz",
          password: "Farzin2026!",
        })
      ).body;
      const b = (
        await http("/api/auth/login", "POST", {
          identifier: "samarkand_queen",
          password: "Farzin2026!",
        })
      ).body;
      const connect = async (token) => {
        const s = io(`http://127.0.0.1:${port}`, {
          transports: ["websocket"],
          auth: { token, game: "checkers" },
          reconnection: false,
        });
        sockets.push(s);
        await event(s, "connect");
        return s;
      };
      const sa = await connect(a.accessToken),
        sb = await connect(b.accessToken),
        guest = await connect(null);
      assert.equal((await ack(guest, "create")).error, "LOGIN_REQUIRED");
      const room = await ack(sa, "create");
      assert.match(room.code, /^[A-F0-9]{8}$/);
      const whiteState = event(sa, "checkers:state");
      const joined = await ack(sb, "join", { code: room.code });
      assert.equal(joined.ok, true);
      const first = await whiteState;
      assert.equal(first.white.id, a.user.id);
      assert.equal(first.black.id, b.user.id);
      assert.equal(first.state.board.filter(Boolean).length, 24);
      assert.ok(first.firstMoveRemainingMs > 58000);
      assert.equal(
        (await ack(sb, "move", { id: first.id, path: [17, 24] })).error,
        "NOT_YOUR_TURN",
      );
      assert.equal(
        (await ack(sa, "move", { id: first.id, path: [40, 41] })).error,
        "ILLEGAL_MOVE",
      );
      const moved = await ack(sa, "move", { id: first.id, path: [40, 33] });
      assert.equal(moved.ok, true);
      assert.equal(moved.game.state.turn, "b");
      assert.equal(moved.game.moves.length, 1);
      await new Promise((r) => setTimeout(r, 100));
      const sync = await ack(sb, "sync", { id: first.id });
      assert.ok(sync.game.clocks.b < 300000);
      assert.equal(sync.game.clocks.w, 300000);
      const illegal = await ack(sa, "move", { id: first.id, path: [17, 24] });
      assert.equal(illegal.error, "NOT_YOUR_TURN");
      assert.equal(
        (await ack(sa, "draw", { id: first.id, accept: true })).error,
        "DRAW_NOT_OFFERED",
      );
      assert.equal((await ack(sa, "draw", { id: first.id })).ok, true);
      assert.equal(
        (await ack(sb, "draw", { id: first.id, accept: true })).ok,
        true,
      );
      const history = await http(
        "/api/checkers/games",
        "GET",
        null,
        a.accessToken,
      );
      assert.equal(history.status, 200);
      assert.equal(history.body.games[0].id, first.id);
      assert.equal(history.body.games[0].result, "1/2-1/2");
      const replay = await http(
        `/api/checkers/games/${first.id}`,
        "GET",
        null,
        b.accessToken,
      );
      assert.equal(replay.body.game.moves.length, 1);
      const profile = await http("/api/players/nodir_uz");
      assert.equal(profile.body.player.rating, a.user.rating);
      assert.equal(
        profile.body.games.some((g) => g.id === first.id),
        false,
      );
      const shop = await http("/api/shop");
      assert.ok(shop.body.items.length);
      assert.equal(
        (await http("/api/auth/me", "GET", null, a.accessToken)).body.user
          .coins,
        a.user.coins,
      );
      assert.equal((await ack(sa, "queue")).queued, true);
      const queuedGame = event(sa, "checkers:state");
      assert.equal((await ack(sb, "queue")).ok, true);
      const next = await queuedGame;
      assert.equal((await ack(sa, "resign", { id: next.id })).ok, true);
      assert.equal(
        (
          await http(
            `/api/checkers/games/${next.id}`,
            "GET",
            null,
            a.accessToken,
          )
        ).body.game.result,
        "0-1",
      );
      const incomingInvite = event(sb, "checkers:incoming");
      assert.equal(
        (await ack(sa, "create", { targetUserId: b.user.id })).ok,
        true,
      );
      const invite = await incomingInvite;
      assert.equal(invite.from.id, a.user.id);
      assert.equal((await ack(sb, "join", { code: invite.code })).ok, true);
    } finally {
      sockets.forEach((s) => s.disconnect());
      child.kill("SIGTERM");
      await new Promise((r) => child.once("exit", r));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
