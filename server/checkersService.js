"use strict";
const crypto = require("node:crypto");
const rules = require("./checkersRules.cjs");

// Independent protocol and game storage: chess ELO, coins and game history are
// never changed by draughts games. Accounts and all cosmetic purchases are shared.
function installCheckers({ app, io, requireAuth, getDb }) {
  const rooms = new Map();
  const pending = new Map();
  const queue = new Set();
  const rates = new Map();
  let operations = Promise.resolve();
  const roomName = (id) => `checkers:${id}`;
  const sideFor = (g, s) =>
    g.white?.id === s.data.userId
      ? "w"
      : g.black?.id === s.data.userId
        ? "b"
        : null;
  function snapshot(g) {
    const clocks = { ...g.clocks };
    if (g.status === "active" && g.moves.length)
      clocks[g.state.turn] = Math.max(
        0,
        clocks[g.state.turn] - (Date.now() - g.lastAt),
      );
    return {
      id: g.id,
      state: g.state,
      white: g.white,
      black: g.black,
      status: g.status,
      result: g.result,
      reason: g.reason,
      moves: g.moves,
      clocks,
      createdAt: g.createdAt,
      endedAt: g.endedAt,
      drawBy: g.drawBy,
      firstMoveRemainingMs:
        g.status === "active" && !g.moves.length
          ? Math.max(0, 60000 - (Date.now() - g.createdAt))
          : null,
    };
  }
  async function persist(g) {
    const db = getDb(),
      value = snapshot(g);
    if (db.pool)
      await db.pool.query(
        `INSERT INTO checkers_games (id, white_id, black_id, snapshot) VALUES ($1,$2,$3,$4::jsonb)
      ON CONFLICT (id) DO UPDATE SET snapshot = EXCLUDED.snapshot`,
        [g.id, g.white.id, g.black?.id || null, JSON.stringify(value)],
      );
    else {
      db.data.checkersGames ||= {};
      db.data.checkersGames[g.id] = value;
      db._save();
    }
  }
  const broadcast = (g) =>
    io.to(roomName(g.id)).emit("checkers:state", snapshot(g));
  async function finish(g, result, reason) {
    if (g.status !== "active") return;
    if (g.moves.length)
      g.clocks[g.state.turn] = Math.max(
        0,
        g.clocks[g.state.turn] - (Date.now() - g.lastAt),
      );
    g.status = reason === "no_first_move" ? "aborted" : "completed";
    g.result = result;
    g.reason = reason;
    g.endedAt = Date.now();
    broadcast(g);
    try {
      await persist(g);
      g.persisted = true;
    } catch (err) {
      console.error("[CHECKERS SAVE]", err.message);
    }
  }
  async function player(socket, cosmetics = false) {
    if (!socket.data.userId) throw new Error("LOGIN_REQUIRED");
    const user = await getDb().findUserById(socket.data.userId);
    if (!user || user.isBanned) throw new Error("LOGIN_REQUIRED");
    const items = cosmetics ? await getDb().listShopItems(true) : [];
    const item = (id) => items.find((entry) => entry.id === id) || null;
    return {
      ...(cosmetics
        ? {
            equippedFrame: item(user.equippedFrameId),
            equippedEffect: item(user.equippedEffectId),
            equippedAvatar: item(user.equippedAvatarId),
          }
        : {}),
      id: user.id,
      displayName: user.displayName,
      username: user.username,
      avatarUrl: user.avatarUrl || null,
    };
  }
  const activeFor = (s) =>
    [...rooms.values()].find((g) => g.status === "active" && sideFor(g, s));
  function join(g, socket) {
    socket.join(roomName(g.id));
    socket.emit("checkers:state", snapshot(g));
  }
  function start(white, black, sockets) {
    if ([...rooms.values()].filter((g) => g.status === "active").length >= 1000)
      throw new Error("REQUEST_FAILED");
    const g = {
      id: crypto.randomUUID(),
      state: rules.initialState(),
      white,
      black,
      status: "active",
      result: null,
      reason: null,
      moves: [],
      clocks: { w: 300000, b: 300000 },
      lastAt: Date.now(),
      createdAt: Date.now(),
      endedAt: null,
      drawBy: null,
    };
    rooms.set(g.id, g);
    sockets.forEach((s) => {
      s.join(roomName(g.id));
    });
    broadcast(g);
    io.to(roomName(g.id)).emit("checkers:matched", snapshot(g));
    return g;
  }
  io.on("connection", (socket) => {
    function handle(event, fn) {
      socket.on(`checkers:${event}`, async (data = {}, ack) => {
        const reply = typeof ack === "function" ? ack : () => {};
        const bucket = rates.get(socket.id) || { count: 0, since: Date.now() };
        if (Date.now() - bucket.since > 10000) {
          bucket.count = 0;
          bucket.since = Date.now();
        }
        rates.set(socket.id, bucket);
        if (++bucket.count > 50)
          return reply({ ok: false, error: "RATE_LIMITED" });
        try {
          if (!data || typeof data !== "object")
            throw new Error("INVALID_REQUEST");
          await player(socket);
          const run = operations.then(() => fn(data, reply));
          operations = run.catch(() => {});
          await run;
        } catch (err) {
          reply({
            ok: false,
            error:
              err.message === "LOGIN_REQUIRED"
                ? err.message
                : [
                      "ILLEGAL_MOVE",
                      "INVALID_MOVE",
                      "ROOM_NOT_FOUND",
                      "NOT_YOUR_TURN",
                      "ALREADY_PLAYING",
                      "NOT_A_PLAYER",
                      "DRAW_NOT_OFFERED",
                    ].includes(err.message)
                  ? err.message
                  : "REQUEST_FAILED",
          });
        }
      });
    }
    handle("create", async ({ targetUserId }, reply) => {
      const active = activeFor(socket);
      if (active) {
        join(active, socket);
        return reply({ ok: true, game: snapshot(active) });
      }
      queue.delete(socket.id);
      for (const [code, p] of pending)
        if (p.player.id === socket.data.userId) pending.delete(code);
      if (pending.size >= 500) throw new Error("REQUEST_FAILED");
      if (targetUserId != null) {
        if (
          typeof targetUserId !== "string" ||
          !/^[\da-f-]{36}$/i.test(targetUserId) ||
          targetUserId === socket.data.userId
        )
          throw new Error("ROOM_NOT_FOUND");
        const target = await getDb().findUserById(targetUserId);
        if (
          !target ||
          target.isBanned ||
          ![...io.sockets.sockets.values()].some(
            (s) =>
              s.data.userId === targetUserId &&
              s.handshake.auth?.game === "checkers",
          )
        )
          throw new Error("ROOM_NOT_FOUND");
        if (
          [...rooms.values()].some(
            (g) =>
              g.status === "active" &&
              (g.white.id === targetUserId || g.black.id === targetUserId),
          )
        )
          throw new Error("ALREADY_PLAYING");
      }
      const code = crypto.randomBytes(4).toString("hex").toUpperCase();
      pending.set(code, {
        player: await player(socket, true),
        socketId: socket.id,
        at: Date.now(),
        targetUserId,
      });
      if (targetUserId)
        io.to(`user:${targetUserId}`).emit("checkers:incoming", {
          code,
          from: await player(socket),
          expiresAt: Date.now() + 120000,
        });
      reply({ ok: true, code });
    });
    handle("cancel", async (_, reply) => {
      queue.delete(socket.id);
      for (const [code, p] of pending)
        if (p.socketId === socket.id) pending.delete(code);
      reply({ ok: true });
    });
    handle("join", async ({ code }, reply) => {
      const p =
        typeof code === "string"
          ? pending.get(code.trim().toUpperCase())
          : null;
      if (
        !p ||
        (p.targetUserId && p.targetUserId !== socket.data.userId) ||
        Date.now() - p.at > 120000 ||
        p.player.id === socket.data.userId
      )
        throw new Error("ROOM_NOT_FOUND");
      const host = io.sockets.sockets.get(p.socketId);
      if (!host) throw new Error("ROOM_NOT_FOUND");
      if (activeFor(socket) || activeFor(host))
        throw new Error("ALREADY_PLAYING");
      const peer = await player(socket, true);
      await player(host);
      // Revalidate after asynchronous account lookups; only one join wins.
      if (
        pending.get(code.trim().toUpperCase()) !== p ||
        activeFor(socket) ||
        activeFor(host)
      )
        throw new Error("ROOM_NOT_FOUND");
      pending.delete(code.trim().toUpperCase());
      queue.delete(socket.id);
      queue.delete(host.id);
      const g = start(p.player, peer, [host, socket]);
      reply({ ok: true, game: snapshot(g) });
    });
    handle("queue", async (_, reply) => {
      const active = activeFor(socket);
      if (active) {
        join(active, socket);
        return reply({ ok: true, game: snapshot(active) });
      }
      for (const [code, p] of pending)
        if (p.player.id === socket.data.userId) pending.delete(code);
      const me = await player(socket, true);
      for (const id of queue) {
        const peer = io.sockets.sockets.get(id);
        if (!peer || activeFor(peer)) {
          queue.delete(id);
          continue;
        }
        if (peer.data.userId === socket.data.userId) continue;
        const them = await player(peer, true);
        if (!queue.has(id) || activeFor(socket) || activeFor(peer)) continue;
        queue.delete(id);
        queue.delete(socket.id);
        const g = start(them, me, [peer, socket]);
        reply({ ok: true, game: snapshot(g) });
        return;
      }
      queue.add(socket.id);
      reply({ ok: true, queued: true });
    });
    handle("sync", async ({ id }, reply) => {
      const g = typeof id === "string" ? rooms.get(id) : activeFor(socket);
      if (!g) throw new Error("ROOM_NOT_FOUND");
      join(g, socket);
      reply({ ok: true, game: snapshot(g) });
    });
    const gameFor = (id, socket) => {
      const g = rooms.get(id);
      if (!g || g.status !== "active") throw new Error("ROOM_NOT_FOUND");
      const side = sideFor(g, socket);
      if (!side) throw new Error("NOT_A_PLAYER");
      return [g, side];
    };
    async function expired(g) {
      if (!g.moves.length && Date.now() - g.createdAt >= 60000) {
        await finish(g, "*", "no_first_move");
        return true;
      }
      if (g.moves.length && g.clocks[g.state.turn] <= Date.now() - g.lastAt) {
        g.clocks[g.state.turn] = 0;
        await finish(g, g.state.turn === "w" ? "0-1" : "1-0", "timeout");
        return true;
      }
      return false;
    }
    handle("move", async ({ id, path }, reply) => {
      const [g, side] = gameFor(id, socket);
      if (g.state.turn !== side) throw new Error("NOT_YOUR_TURN");
      if (await expired(g)) return reply({ ok: false, error: "GAME_OVER" });
      // Validate before touching clocks; an illegal move cannot charge time twice.
      const next = rules.applyMove(g.state, path);
      const now = Date.now();
      if (g.moves.length) g.clocks[side] -= now - g.lastAt;
      const capture = rules.legalMoves(g.state)[0]?.captures.length > 0;
      g.moves.push({
        path,
        label: rules.notation(path, Boolean(capture)),
        state: next,
      });
      g.state = next;
      g.lastAt = now;
      g.drawBy = null;
      const result = rules.outcome(next);
      if (result) await finish(g, result.result, result.reason);
      else broadcast(g);
      reply({ ok: true, game: snapshot(g) });
    });
    handle("resign", async ({ id }, reply) => {
      const [g, side] = gameFor(id, socket);
      await finish(g, side === "w" ? "0-1" : "1-0", "resignation");
      reply({ ok: true });
    });
    handle("draw", async ({ id, accept }, reply) => {
      const [g, side] = gameFor(id, socket);
      if (accept) {
        if (!g.drawBy || g.drawBy === side) throw new Error("DRAW_NOT_OFFERED");
        await finish(g, "1/2-1/2", "agreement");
      } else {
        g.drawBy = side;
        broadcast(g);
      }
      reply({ ok: true });
    });
    socket.on("disconnect", () => {
      queue.delete(socket.id);
      rates.delete(socket.id);
      for (const [code, p] of pending)
        if (p.socketId === socket.id) pending.delete(code);
    });
  });
  app.get("/api/checkers/games", requireAuth, async (req, res) => {
    try {
      const db = getDb();
      const games = db.pool
        ? (
            await db.pool.query(
              "SELECT snapshot FROM checkers_games WHERE white_id = $1 OR black_id = $1 ORDER BY (snapshot->>'endedAt')::bigint DESC LIMIT 30",
              [req.user.id],
            )
          ).rows.map((r) => r.snapshot)
        : Object.values(db.data.checkersGames || {})
            .filter(
              (g) => g.white.id === req.user.id || g.black?.id === req.user.id,
            )
            .sort((a, b) => b.endedAt - a.endedAt)
            .slice(0, 30);
      res.json({ games });
    } catch (err) {
      res.status(500).json({ error: "HISTORY_UNAVAILABLE" });
    }
  });
  app.get("/api/checkers/games/:id", requireAuth, async (req, res) => {
    if (!/^[\da-f-]{36}$/i.test(req.params.id))
      return res.status(400).json({ error: "INVALID_ID" });
    try {
      const db = getDb(),
        game = rooms.has(req.params.id)
          ? snapshot(rooms.get(req.params.id))
          : db.pool
            ? (
                await db.pool.query(
                  "SELECT snapshot FROM checkers_games WHERE id = $1",
                  [req.params.id],
                )
              ).rows[0]?.snapshot
            : db.data.checkersGames?.[req.params.id];
      if (!game) return res.status(404).json({ error: "GAME_NOT_FOUND" });
      res.json({ game });
    } catch {
      res.status(500).json({ error: "HISTORY_UNAVAILABLE" });
    }
  });
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [code, p] of pending)
      if (now - p.at > 120000) pending.delete(code);
    for (const [id, g] of rooms) {
      if (g.status !== "active") {
        if (!g.persisted && !g.saving && (!g.retryAt || now >= g.retryAt)) {
          g.saving = true;
          void persist(g)
            .then(() => {
              g.persisted = true;
            })
            .catch((err) => {
              g.retryAt = Date.now() + 10000;
              console.error("[CHECKERS SAVE]", err.message);
            })
            .finally(() => {
              g.saving = false;
            });
        }
        if (g.persisted && now - g.endedAt > 600000) rooms.delete(id);
        continue;
      }
      if (!g.moves.length && now - g.createdAt >= 60000)
        operations = operations
          .then(() =>
            g.status === "active" && !g.moves.length
              ? finish(g, "*", "no_first_move")
              : undefined,
          )
          .catch((err) => console.error("[CHECKERS]", err.message));
      else if (g.moves.length && g.clocks[g.state.turn] <= now - g.lastAt) {
        operations = operations
          .then(() => {
            if (
              g.status === "active" &&
              g.clocks[g.state.turn] <= Date.now() - g.lastAt
            ) {
              g.clocks[g.state.turn] = 0;
              return finish(g, g.state.turn === "w" ? "0-1" : "1-0", "timeout");
            }
          })
          .catch((err) => console.error("[CHECKERS]", err.message));
      }
    }
  }, 500);
  timer.unref();
  return {
    close: () => clearInterval(timer),
    hasActiveUser: (id) =>
      [...rooms.values()].some(
        (g) =>
          (g.status === "active" || !g.persisted) &&
          (g.white.id === id || g.black?.id === id),
      ),
  };
}
module.exports = { installCheckers };
