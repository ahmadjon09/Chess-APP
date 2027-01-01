"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  net = require("node:net");
const { spawn } = require("node:child_process");
const { io } = require("socket.io-client");
const event = (s, name) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${name}`)), 5000);
    s.once(name, (v) => {
      clearTimeout(t);
      resolve(v);
    });
  });
const ack = (s, name, data) =>
  new Promise((resolve, reject) =>
    s
      .timeout(12000)
      .emit(name, data, (err, res) => (err ? reject(err) : resolve(res))),
  );
test(
  "active reports, direct admin bot control and managed bot accounts have no stakes",
  { timeout: 40000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "farzin-admin-bot-")),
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
      const a = (
        await http("/api/auth/login", "POST", {
          identifier: "admin_farzin",
          password: "AdminChess2026!",
        })
      ).body;
      const b = (
        await http("/api/auth/login", "POST", {
          identifier: "nodir_uz",
          password: "Farzin2026!",
        })
      ).body;
      const c = (
        await http("/api/auth/login", "POST", {
          identifier: "samarkand_queen",
          password: "Farzin2026!",
        })
      ).body;
      const connect = async (token) => {
        const s = io(`http://127.0.0.1:${port}`, {
          transports: ["websocket"],
          auth: { token },
          reconnection: false,
        });
        sockets.push(s);
        await event(s, "connect");
        return s;
      };
      const sa = await connect(a.accessToken),
        sb = await connect(b.accessToken);
      const created = event(sa, "challenge:created");
      sa.emit("challenge:create", {
        color: "white",
        timeControl: "5+0",
        rated: true,
      });
      const room = await created;
      const both = Promise.all([
        event(sa, "match:found"),
        event(sb, "match:found"),
      ]);
      sb.emit("challenge:accept", { code: room.code });
      const [match] = await both;
      const gameId = match.gameId;
      const report = {
        reportedUserId: a.user.id,
        gameId,
        category: "cheating",
        details: "Please review this active game.",
      };
      assert.equal(
        (await http("/api/reports", "POST", report, b.accessToken)).status,
        201,
      );
      assert.equal(
        (
          await http(
            "/api/reports",
            "POST",
            { ...report, reportedUserId: b.user.id },
            b.accessToken,
          )
        ).status,
        400,
      );
      assert.equal(
        (await http("/api/reports", "POST", report, c.accessToken)).status,
        403,
      );
      assert.equal(
        (
          await http(
            "/api/reports",
            "POST",
            { ...report, gameId: "invalid" },
            b.accessToken,
          )
        ).status,
        400,
      );
      const reports = await http(
        "/api/admin/reports",
        "GET",
        null,
        a.accessToken,
      );
      assert.equal(reports.body.reports[0].gameId, gameId);
      assert.equal(
        (await http("/api/admin/bot/games", "GET", null, b.accessToken)).status,
        403,
      );
      assert.equal(
        (
          await http(
            `/api/admin/bot/games/${gameId}`,
            "POST",
            { enabled: true },
            b.accessToken,
          )
        ).status,
        403,
      );
      assert.equal(
        (await ack(sa, "game:admin_bot_step", { gameId })).ok,
        false,
      );
      const publicBotChange = event(sb,"game:state");
      let offered = await http(
        `/api/admin/bot/games/${gameId}`,
        "POST",
        { enabled: true },
        a.accessToken,
      );
      assert.equal(offered.status, 200);
      assert.equal(offered.body.game.botOfferBy, null);
      assert.equal(offered.body.game.botControl.w, true);
      assert.equal(offered.body.game.rated, false);
      const publicGame=(await publicBotChange).game;
      assert.equal(publicGame.botControl.w,false);
      assert.equal(publicGame.rated,false);
      assert.doesNotMatch(publicGame.pgn,/FARZIN Bot|Stockfish/);

      assert.equal((await ack(sb, "game:bot_respond", {gameId,accept:false})).ok,false);
      const active = await http(
        "/api/admin/bot/games",
        "GET",
        null,
        a.accessToken,
      );
      assert.equal(active.body.games[0].botControl.w, true);
      assert.equal(active.body.games[0].rated, false);
      assert.equal(active.body.games[0].botPractice, true);
      assert.equal(
        (await ack(sb, "game:admin_bot_step", { gameId })).ok,
        false,
      );
      assert.equal((await ack(sa, "game:admin_bot_step", { gameId })).ok, true);
      let state = await http(`/api/games/live/${gameId}`);
      assert.equal(state.body.game.moves.length, 1);
      assert.equal(state.body.game.turn, "b");
      assert.equal(state.body.game.botControl.w, false, "Public state does not disclose admin automation");
      const { Chess } = require("chess.js");
      const board = new Chess(state.body.game.fen);
      for (let ply = 1; ply < 6; ply++) {
        if (board.turn() === "w") {
          assert.equal(
            (await ack(sa, "game:admin_bot_step", { gameId })).ok,
            true,
          );
          state = await http(`/api/games/live/${gameId}`);
          board.load(state.body.game.fen);
        } else {
          const m = board.moves({ verbose: true })[0];
          assert.equal(
            (
              await ack(sb, "game:move", {
                gameId,
                from: m.from,
                to: m.to,
                promotion: m.promotion,
              })
            ).ok,
            true,
          );
          board.move(m);
        }
      }
      assert.equal(
        (
          await http(
            `/api/admin/bot/games/${gameId}`,
            "POST",
            { enabled: false },
            a.accessToken,
          )
        ).body.game.botControl.w,
        false,
      );
      const over = event(sa, "game:over");
      await ack(sb, "game:resign", { gameId });
      await over;
      const archive = await http(`/api/games/history/${gameId}`);
      assert.equal(archive.body.game.rated, false);
      assert.match(archive.body.game.pgn, /FARZIN Test game/);
      assert.equal(
        (await http("/api/auth/me", "GET", null, a.accessToken)).body.user
          .coins,
        a.user.coins,
      );
      assert.equal(
        (await http("/api/auth/me", "GET", null, b.accessToken)).body.user
          .rating,
        b.user.rating,
      );
      const botList = await http('/api/admin/bots','GET',null,a.accessToken);
      assert.equal(botList.body.bots.length,5);
      assert.deepEqual(botList.body.bots.map(x=>x.level),[1,2,3,3,3]);
      assert.deepEqual(botList.body.bots.map(x=>x.elo).filter(Boolean).sort((a,b)=>a-b),[1000,2000,3000]);
      const managed = botList.body.bots[0];
      assert.equal((await http(`/api/players/${managed.username}`)).body.player.online,true);
      assert.ok((await http('/api/players')).body.players.some(p=>p.id===managed.id&&p.bot&&p.online));
      assert.equal(managed.bot,true);
      assert.equal(managed.enabled,true,'New bots are ready without a manual create action');
      assert.equal((await http(`/api/admin/bots/${managed.id}`,'POST',{enabled:true},b.accessToken)).status,403);
      assert.equal((await http(`/api/admin/bots/${managed.id}`,'POST',{enabled:true},a.accessToken)).body.bot.enabled,true);
      assert.equal((await http('/api/bots')).body.bots[0].bot,true);
      const managedStart = await http(`/api/bots/${managed.id}/play`,'POST',{},a.accessToken);
      assert.equal(managedStart.status,201);
      const botGameId=managedStart.body.game.id;
      assert.equal(managedStart.body.game.black.bot,true);
      assert.equal(managedStart.body.game.rated,false);
      const retry=await http(`/api/bots/${managed.id}/play`,'POST',{},a.accessToken);
      assert.equal(retry.status,200);assert.equal(retry.body.game.id,botGameId);

      assert.equal((await http(`/api/presence?ids=${managed.id}`,'GET',null,a.accessToken)).body.online[managed.id],true);
      const frames=(await http('/api/shop?type=frame')).body.items;
      const shop=(await http('/api/shop')).body.items;
      const createdAvatar=await http('/api/admin/shop/items','POST',{type:'avatar',slug:'test-bot-avatar',nameUz:'Test Avatar',nameRu:'Test Avatar',nameEn:'Test Avatar',priceCoins:0,imageUrl:'/icons/farzin-mark.png'},a.accessToken);
      assert.equal(createdAvatar.status,201);
      const avatar=createdAvatar.body.item;
      assert.ok(avatar);
      const editPath=`/api/admin/bots/${managed.id}`;
      assert.equal((await http(editPath,'PATCH',{displayName:'Edited'},b.accessToken)).status,403);
      assert.equal((await http(editPath,'PATCH',{bio:'x'.repeat(501)},a.accessToken)).status,400);
      assert.equal((await http(editPath,'PATCH',{equippedFrameId:avatar.id},a.accessToken)).status,400);
      assert.equal((await http(editPath,'PATCH',{passwordHash:'bad'},a.accessToken)).status,400);
      const edited=await http(editPath,'PATCH',{displayName:'Test Bot',bio:'b'.repeat(500),equippedAvatarId:avatar.id,strength:'3000'},a.accessToken);
      assert.equal(edited.status,200);assert.equal(edited.body.bot.elo,3000);
      assert.equal(edited.body.bot.equippedAvatarId,avatar.id);
      const publicProfile=(await http(`/api/players/${managed.username}`)).body.player;
      assert.equal(publicProfile.displayName,'Test Bot');assert.equal(publicProfile.bio.length,500);
      // Restore strength before running the existing low-latency move tests.
      assert.equal((await http(editPath,'PATCH',{strength:'easy',equippedAvatarId:null},a.accessToken)).status,200);
      assert.equal((await http('/api/users/me','PATCH',{bio:'a'.repeat(500)},b.accessToken)).status,200);
      assert.equal((await http('/api/users/me','PATCH',{bio:'a'.repeat(501)},b.accessToken)).status,400);

      assert.ok(frames.length);
      assert.equal((await http(`/api/admin/bots/${managed.id}/frame`,'POST',{frameId:frames[0].id},b.accessToken)).status,403);
      assert.equal((await http(`/api/admin/bots/${managed.id}/frame`,'POST',{frameId:frames[0].id},a.accessToken)).body.bot.equippedFrameId,frames[0].id);
      const found=event(sb,'match:found');
      const challenged=await ack(sb,'challenge:player',{userId:managed.id,timeControl:'5+0'});
      assert.equal(challenged.ok,true,'Bot accepts a second player while the first game is active');
      const second=(await found).game;
      assert.equal(second.black.userId,managed.id);
      assert.notEqual(second.id,botGameId);
      assert.equal(second.black.equippedFrame.id,frames[0].id);
      assert.equal((await ack(sb,'game:move',{gameId:second.id,from:'e2',to:'e4'})).ok,true);
      for(let n=0;n<3;n++) {
        const snap=(await http(`/api/games/live/${botGameId}`)).body.game;
        const position=new Chess(snap.fen), move=position.moves({verbose:true})[0];
        assert.equal((await ack(sa,'game:move',{gameId:botGameId,from:move.from,to:move.to,promotion:move.promotion})).ok,true);
        const deadline=Date.now()+6000;
        let updated;
        do {await new Promise(r=>setTimeout(r,100));updated=(await http(`/api/games/live/${botGameId}`)).body.game;} while(updated.moves.length < (n+1)*2 && Date.now()<deadline);
        assert.equal(updated.moves.length,(n+1)*2,'Managed account answers without a browser bot client');
      }
      const other=(await http(`/api/games/live/${second.id}`)).body.game;
      assert.equal(other.moves.length,2,'Same bot answers independently in both games');
      const secondOver=event(sb,'game:over');await ack(sb,'game:resign',{gameId:second.id});await secondOver;
      const managedOver=event(sa,'game:over');await ack(sa,'game:resign',{gameId:botGameId});await managedOver;
      const afterManaged=(await http('/api/auth/me','GET',null,a.accessToken)).body.user;
      assert.equal(afterManaged.rating,a.user.rating);assert.equal(afterManaged.coins,a.user.coins);
      const expert=botList.body.bots.find(bot=>bot.elo===2000);
      const expertStart=await http(`/api/bots/${expert.id}/play`,'POST',{},a.accessToken);
      assert.equal(expertStart.status,201);
      assert.equal(expertStart.body.game.black.botElo,2000);
      const expertId=expertStart.body.game.id;
      assert.equal((await ack(sa,'game:move',{gameId:expertId,from:'e2',to:'e4'})).ok,true);
      let expertState;
      const expertDeadline=Date.now()+8000;
      do {await new Promise(r=>setTimeout(r,100));expertState=(await http(`/api/games/live/${expertId}`)).body.game;} while(expertState.moves.length<2&&Date.now()<expertDeadline);
      assert.equal(expertState.moves.length,2,'2000 profile responds through the full authoritative path');
      const expertOver=event(sa,'game:over');await ack(sa,'game:resign',{gameId:expertId});await expertOver;
      const botProfile=(await http(`/api/players/${managed.username}`)).body.player;
      assert.equal(botProfile.bot,true);assert.equal(botProfile.rating,400);assert.equal(botProfile.gamesPlayed,0);
      await http(`/api/admin/bots/${managed.id}`,'POST',{enabled:false},a.accessToken);
      assert.equal((await http(`/api/bots/${managed.id}/play`,'POST',{},a.accessToken)).status,404);
      assert.equal((await http(`/api/presence?ids=${managed.id}`,'GET',null,a.accessToken)).body.online[managed.id],false);
      const disabledList=await http('/api/admin/bots','GET',null,a.accessToken);
      assert.equal(disabledList.body.bots.find(bot=>bot.id===managed.id).enabled,false,'Provisioning preserves admin disable');
      assert.equal((await http(`/api/admin/users/${managed.id}`,'DELETE',null,a.accessToken)).status,200);
      const healed=await Promise.all([http('/api/bots'),http('/api/admin/bots','GET',null,a.accessToken)]);
      const restored=healed[1].body.bots;
      assert.equal(restored.length,5);
      assert.equal(restored.find(bot=>bot.username===managed.username).bot,true);
      assert.notEqual(restored.find(bot=>bot.username===managed.username).id,managed.id,'Missing bot is automatically recreated');


    } finally {
      sockets.forEach((s) => s.disconnect());
      child.kill("SIGTERM");
      await new Promise((r) => child.once("exit", r));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

test("PostgreSQL report migration allows a validated live UUID before game archival", async () => {
  const { PGlite } = require("@electric-sql/pglite");
  const db = new PGlite();
  try {
    const schema = fs
      .readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8")
      .replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";', "");
    await db.exec(schema);
    await db.exec(
      "ALTER TABLE reports ADD CONSTRAINT reports_game_id_fkey FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE SET NULL;",
    );
    await db.exec(
      "ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_game_id_fkey;",
    );
    const liveId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    await db.query(
      "INSERT INTO reports (game_id,category,details) VALUES ($1,'cheating','Live game evidence')",
      [liveId],
    );
    assert.equal(
      (await db.query("SELECT game_id FROM reports")).rows[0].game_id,
      liveId,
    );
  } finally {
    await db.close();
  }
});
