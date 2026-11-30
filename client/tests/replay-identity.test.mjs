import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

test('replay renders both archived players with their equipped avatar and frame, including guest fallback', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { ReplayContent } = await vite.ssrLoadModule('/src/pages/ReplayPage.tsx');
    const { SettingsProvider } = await vite.ssrLoadModule('/src/context/SettingsContext.tsx');
    const game = { id: 'id', pgn: '1. e4 e5 *', result: '*', whiteName: 'Alice', blackName: 'Bob', whitePlayer: { displayName: 'Alice', avatarUrl: '/alice.png', equippedFrame: { imageUrl: '/frame-white.png' } }, blackPlayer: { displayName: 'Bob', equippedAvatar: { imageUrl: '/bob.gif' }, equippedFrame: { imageUrl: '/frame-black.png' } } };
    const render = value => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(SettingsProvider, null, React.createElement(ReplayContent, { game: value, analysisGameId: null, backPath: '/' }))));
    const html = render(game);
    for (const value of ['Alice', 'Bob', '/alice.png', '/bob.gif', '/frame-white.png', '/frame-black.png']) assert.ok(html.includes(value), value);
    const guest = render({ ...game, whitePlayer: null, blackPlayer: null });
    assert.ok(guest.includes('Alice') && guest.includes('Bob'));
  } finally { await vite.close(); }
});
