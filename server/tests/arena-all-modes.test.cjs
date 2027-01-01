// Har bir Fun Arena rejimi challenge orqali boshlanib, kamida 1 haqiqiy yurish qabul qilinishini tekshiramiz.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { spawn } = require('node:child_process'); const net = require('node:net');
const { io } = require('socket.io-client');
const root = path.join(__dirname, '..');
const VARIANTS = ['standard','chess960','kingOfTheHill','threeCheck','atomic','crazyhouse','fogOfWar','duckChess','horde','manaChess','meteorStorm','portalBoard','draftArmy','bossFight','timeRewind','gravityChess','mirrorClones','lavaFloor','powerCards'];
let server, port, dir;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }
function once(socket, event, timeout = 12000) { return new Promise((res, rej) => { const t = setTimeout(() => { socket.off(event, h); rej(new Error(event + ' timeout')); }, timeout); const h = (x) => { clearTimeout(t); res(x); }; socket.once(event, h); }); }
function emitAck(socket, event, payload, timeout = 12000) { return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error(event + ' ack timeout')), timeout); socket.emit(event, payload, (a) => { clearTimeout(t); res(a); }); }); }
// variant bo'yicha 1-yurish (oq tomon) — rejimga mos eng oddiy legal yurish
const FIRST_MOVE = {
  standard: { from: 'e2', to: 'e4' }, chess960: { from: 'e2', to: 'e4' }, kingOfTheHill: { from: 'e2', to: 'e4' },
  threeCheck: { from: 'e2', to: 'e4' }, atomic: { from: 'e2', to: 'e4' }, crazyhouse: { from: 'e2', to: 'e4' },
  fogOfWar: { from: 'e2', to: 'e4' }, duckChess: { from: 'e2', to: 'e4' }, horde: { from: 'e7', to: 'e5' },
  manaChess: { from: 'e2', to: 'e4' }, meteorStorm: { from: 'e2', to: 'e4' }, portalBoard: { from: 'e2', to: 'e4' },
  draftArmy: { from: 'e2', to: 'e4' }, bossFight: { from: 'e2', to: 'e4' }, timeRewind: { from: 'e2', to: 'e4' },
  gravityChess: { from: 'e2', to: 'e4' }, mirrorClones: { from: 'e2', to: 'e4' }, lavaFloor: { from: 'e2', to: 'e4' },
  powerCards: { from: 'e2', to: 'e4' },
};
// variant bo'yicha 1-javob yurish (qora tomon) — hammmasi uchun: d7d5 (horde: qora birinchi bo'lib yuradi, oq javobi e7e6)
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-modes-'));
  for (const name of ['server.js', 'accountSql.js', 'sqlAutoMerge.js', 'schema.sql', 'gifUtils.js', 'avatarStorage.js', 'gameAnalysis.js', 'mongoAnalysis.js', 'chatStore.js', 'checkersService.js', 'checkersRules.cjs', 'arenaEngine.js']) fs.copyFileSync(path.join(root, name), path.join(dir, name));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  port = await freePort();
  server = spawn(process.execPath, [path.join(dir, 'server.js')], { cwd: dir, env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: '', REDIS_URL: '', IMGBB_API_KEY: '', PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server boot timeout')), 25000);
    server.stdout.on('data', (chunk) => { if (String(chunk).includes('Listening on')) { clearTimeout(timer); resolve(); } });
    server.stderr.on('data', (chunk) => process.stderr.write(String(chunk)));
    server.on('exit', (code) => { clearTimeout(timer); reject(new Error('server exited: ' + code)); });
  });
});
test.after(async () => { if (server) server.kill('SIGKILL'); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

for (const variant of VARIANTS) {
  test(`rejim ${variant}: challenge + 1 yurish`, { timeout: 40000 }, async () => {
    const mk = () => io(`http://127.0.0.1:${port}`, { transports: ['websocket'], auth: { guestId: 'gm-' + variant + Math.random(), guestName: 'Mehmon' }, reconnection: false });
    const host = mk(); const guest = mk();
    try {
      await Promise.all([once(host, 'connect'), once(guest, 'connect')]);
      // mezbon challenge yaratadi
      const pCode = once(host, 'challenge:created');
      host.emit('challenge:create', { timeControl: '5+0', color: 'white', rated: false, variant, fighter: 'voidMage' });
      const created = await pCode;
      assert.ok(created.code, 'kod kelmadi: ' + JSON.stringify(created));
      // mehmon preview + qabul
      guest.emit('challenge:preview', { code: created.code });
      await once(guest, 'challenge:updated').catch(() => {});
      const pMatchH = once(host, 'match:found'); const pMatchG = once(guest, 'match:found');
      guest.emit('challenge:accept', { code: created.code, fighter: 'flameTyrant' });
      const [mh, mg] = await Promise.all([pMatchH, pMatchG]);
      assert.strictEqual(mh.game.variant, variant);
      assert.strictEqual(mg.game.variant, variant);
      const stateH = once(host, 'game:state'); const stateG = once(guest, 'game:state');
      host.emit('game:join', { gameId: mh.game.id });
      guest.emit('game:join', { gameId: mg.game.id });
      await Promise.all([stateH, stateG]);
      // 1-yurish: horde'da qora birinchi, qolganlarida oq
      const move = FIRST_MOVE[variant];
      const sender = variant === 'horde' ? guest : host;
      const watcher = variant === 'horde' ? host : guest;
      const expectedTurn = sender === host ? 'w' : 'b';
      // moves>=1 bo'lguncha kutamiz (join broadcast'i ham game:state yuboradi — birinchisini olish noto'g'ri)
      const pState = new Promise((res, rej) => {
        const tm = setTimeout(() => rej(new Error('moves>=1 kelmadi')), 12000);
        const h = (x) => { if (x.game && x.game.moves.length >= 1) { clearTimeout(tm); watcher.off('game:state', h); sender.off('game:state', h); res(x); } };
        watcher.on('game:state', h); sender.on('game:state', h);
      });
      sender.emit('game:move', { gameId: mh.game.id, move: { from: move.from, to: move.to } });
      const st = await pState;
      assert.strictEqual(st.game.moves.length, 1, variant + ' 1 yurish qabul qilinmadi');
      assert.strictEqual(st.game.variant, variant);
      if (variant === 'duckChess') {
        // o'rdak fazasi: mezbon o'rdak qo'yishi kerak, keyin navbat qora tomonda
        const pDuck = new Promise((res, rej) => {
          const tm = setTimeout(() => rej(new Error('duck holati kelmadi')), 12000);
          const h = (x) => { if (x.game && x.game.turn === 'b') { clearTimeout(tm); watcher.off('game:state', h); res(x); } };
          watcher.on('game:state', h);
        });
        sender.emit('game:move', { gameId: mh.game.id, move: { duckTo: 'a3' } });
        const st2 = await pDuck;
        assert.strictEqual(st2.game.turn, 'b', 'duck: o‘rdakdan keyin navbat qora tomonda bo‘lishi kerak');
      } else {
        assert.strictEqual(st.game.turn, expectedTurn === 'w' ? 'b' : 'w', variant + ' navbat almashmadi');
      }
    } finally {
      host.disconnect(); guest.disconnect();
    }
  });
}
