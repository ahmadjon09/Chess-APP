'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { PGlite } = require('@electric-sql/pglite');
const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
const seedSource = source.slice(source.indexOf('let botSeedJob = null;'), source.indexOf('const botSummary ='));

function loadSeed(db) {
  const context = vm.createContext({db,enabledBotIds:new Set(),listFarzinBots:async()=>[]});
  return vm.runInContext(seedSource + '\nseedFarzinBots;', context);
}
test('local bot provisioning handles human-name conflicts, concurrency and disabled bots', async () => {
  const users = [{id:'human',username:'farzin_bot_easy',bot:false,passwordHash:'untouched'}];
  let inserts = 0;
  const seed = loadSeed({
    async findUserByUsername(name) { return users.find(u=>u.username===name); },
    async createUser(user) { const row={...user,id:String(++inserts)};users.push(row);return row; },
  });
  await Promise.all([seed(),seed(),seed()]);
  assert.equal(inserts,4);
  assert.equal(users[0].bot,false);
  assert.equal(users[0].passwordHash,'untouched');
  assert.equal(users.find(u=>u.username==='farzin_bot_easy_1').bot,true);
  const easy=users.find(u=>u.botLevel===1);easy.botEnabled=false;
  await seed();assert.equal(easy.botEnabled,false);
  users.splice(users.findIndex(u=>u.botLevel===3),1);
  await seed();assert.equal(inserts,5);assert.equal(users.filter(u=>u.bot).length,4);
});
test('Postgres provisioning inserts bot flags atomically and safely retries after insert conflict', async () => {
  const pg = new PGlite();
  try {
    await pg.exec(fs.readFileSync(require('node:path').join(__dirname,'..','schema.sql'),'utf8').replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";', ''));
    await pg.query("INSERT INTO users (username,username_lower,email,display_name) VALUES ('farzin_bot_easy','farzin_bot_easy','human@example.com','Human')");
    const db={pool:pg,async findUserByUsername(name) {const {rows}=await pg.query('SELECT * FROM users WHERE username_lower=LOWER($1::text)',[name]);const row=rows[0];return row&&{...row,bot:row.is_bot};}};
    const seed=loadSeed(db);await seed();await seed();
    let rows=(await pg.query('SELECT * FROM users WHERE is_bot=TRUE ORDER BY bot_level')).rows;
    assert.equal(rows.length,4);assert.equal(rows[0].username,'farzin_bot_easy_1');
    assert.equal(rows[0].bot_enabled,true);assert.equal(rows[1].bot_level,2);assert.equal(rows[0].password_hash,null);
    await pg.query('UPDATE users SET bot_enabled=FALSE WHERE id=$1',[rows[0].id]);
    await seed();rows=(await pg.query('SELECT * FROM users WHERE is_bot=TRUE ORDER BY bot_level')).rows;
    assert.equal(rows[0].bot_enabled,false);
  } finally {await pg.close();}
});

test('Cloudflare Pages production and branch-preview origins are accepted, lookalike domains are rejected', () => {
  const start = source.indexOf('function isOriginAllowed(origin) {');
  const end = source.indexOf('const googleClient =', start);
  const allowed = vm.runInNewContext(source.slice(start,end)+'\nisOriginAllowed;', {ALLOWED_ORIGINS:[]});
  assert.equal(allowed('https://farzin-shashka.pages.dev'),true);
  assert.equal(allowed('https://branch.farzin-shashka.pages.dev'),true);
  assert.equal(allowed('https://farzin-shashka.pages.dev.attacker.example'),false);
  assert.equal(allowed('https://notpages.dev'),false);
  assert.equal(allowed('https://evil.example'),false);
});
