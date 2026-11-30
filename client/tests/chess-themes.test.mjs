import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const imported = ['chessnut', 'fantasy', 'spatial', 'celtic', 'rhosgfx'];
const kinds = ['p', 'r', 'n', 'b', 'q', 'k'];
test('all new chess styles render complete piece sets and have matching board previews', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { ChessPieceSvg } = await vite.ssrLoadModule('/src/components/chess/ChessPieces.tsx');
    const { BOARD_PALETTES } = await vite.ssrLoadModule('/src/components/chess/ChessBoard.tsx');
    for (const theme of imported) for (const color of ['w', 'b']) for (const type of kinds) {
      const url = `/pieces/${theme}/${color}${type.toUpperCase()}.svg`;
      assert.ok(fs.readFileSync(`public${url}`, 'utf8').startsWith('<svg'), url);
      assert.ok(renderToStaticMarkup(React.createElement(ChessPieceSvg, { theme, color, type })).includes(url));
    }
    assert.match(renderToStaticMarkup(React.createElement(ChessPieceSvg, { theme: 'wood', color: 'w', type: 'k' })), /<svg/);
    for (const board of ['oak', 'rosewood', 'maple', 'ocean', 'sand', 'artisan']) {
      assert.ok(BOARD_PALETTES[board].light && BOARD_PALETTES[board].dark);
    }
    for (const board of ['oak', 'rosewood', 'maple']) assert.match(BOARD_PALETTES[board].texture, /gradient/);
    for (const language of ['uz', 'ru', 'en']) {
      const translations = (await vite.ssrLoadModule(`/src/i18n/${language}.ts`))[language];
      for (const theme of [...imported, 'wood']) assert.ok(translations.settings.pieces[theme]);
      for (const board of ['oak', 'rosewood', 'maple', 'ocean', 'sand', 'artisan']) assert.ok(translations.settings.boards[board]);
    }
  } finally { await vite.close(); }
});

test('service worker install caches every piece and rank asset', async () => {
  const code = fs.readFileSync('public/sw.js', 'utf8');
  const events = {}; let installed;
  const context = { self: { addEventListener: (name, fn) => { events[name] = fn; }, skipWaiting: async () => {} }, caches: { open: async () => ({ addAll: async (assets) => { installed = assets; } }) } };
  vm.runInNewContext(code, context);
  let promise; events.install({ waitUntil(value) { promise = value; } }); await promise;
  for (const theme of imported) for (const color of ['w', 'b']) for (const type of kinds) assert.ok(installed.includes(`/pieces/${theme}/${color}${type.toUpperCase()}.svg`));
  for (const asset of installed) assert.ok(fs.existsSync(`public${asset === '/' ? '/index.html' : asset}`) || asset === '/' || asset === '/index.html', asset);
  assert.ok(installed.includes('/ranks/normalized/image-5.png'));
  for (const path of ['/boards/polyhaven-light.jpg', '/boards/polyhaven-walnut.jpg', '/sounds/real-board/board-move.wav', '/sounds/real-board/board-capture.wav']) assert.ok(installed.includes(path));
});
