import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('player bars show names, side, viewer and active turn', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { PlayerBar } = await vite.ssrLoadModule('/src/components/chess/PlayerBar.tsx');
    const { SettingsProvider } = await vite.ssrLoadModule('/src/context/SettingsContext.tsx');
    const render = (color, name, isSelf, isTurn) => renderToStaticMarkup(React.createElement(SettingsProvider, null, React.createElement(PlayerBar, { player: { displayName: name, rating: 1200 }, color, isSelf, isTurn, isGameActive: true, clockMs: 60000, pieceTheme: 'neo', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' })));
    const white = render('w', 'Alice', true, true);
    const black = render('b', 'Bob', false, false);
    assert.match(white, /Alice/); assert.match(white, /Oq/); assert.match(white, /Siz/); assert.match(white, /Navbat: Alice/);
    assert.match(black, /Bob/); assert.match(black, /Qora/); assert.doesNotMatch(black, /Navbat: Bob/);
  } finally { await vite.close(); }
});
