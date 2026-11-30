import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('league dialog starts at the current tier and shows future levels', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { LeagueModal, leagueView } = await vite.ssrLoadModule('/src/components/common/LeagueModal.tsx');
    const rank = { tier: 'gold', points: 20, season: '2026-11-01T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' };
    const view = leagueView(rank);
    assert.deepEqual(view.visible.map((tier) => tier.key), ['gold', 'ruby', 'diamond']);
    assert.equal(view.next.key, 'ruby'); assert.ok(Math.abs(view.percent - 100 / 3) < 0.001);
    assert.equal(leagueView({ ...rank, tier: 'diamond', points: 52 }).visible.length, 1);
    assert.equal(leagueView().visible.length, 5);
    const html = renderToStaticMarkup(React.createElement(LeagueModal, { rank, lang: 'uz' }));
    assert.match(html, /aria-haspopup="dialog"/); assert.match(html, /Oylik liga/); assert.match(html, /Oltin/);
  } finally { await vite.close(); }
});
