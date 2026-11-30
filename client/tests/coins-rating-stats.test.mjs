import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('compact coins start at 10000, never round up, and retain exact values', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { formatCoins } = await vite.ssrLoadModule('/src/utils/coins.ts');
    const { CoinAmount } = await vite.ssrLoadModule('/src/components/common/CoinAmount.tsx');
    for (const [n, expected] of [[0,'0'], [9999,'9,999'], [10000,'10K'], [12345,'12.3K'], [999999,'999.9K'], [1e6,'1M'], [1e9,'1B'], [1e12,'1T'], [-12000,'-12K']]) assert.equal(formatCoins(n), expected);
    const html = renderToStaticMarkup(React.createElement(CoinAmount, { value: 12345 })); assert.match(html, /12\.3K/); assert.match(html, /12,345/);
    const { LeaderboardStats } = await vite.ssrLoadModule('/src/components/common/LeaderboardStats.tsx');
    const entry = { score: 1234, gamesPlayed: 20, gamesWon: 8, periodGames: 4, periodWins: 2, periodDelta: 9, lastRatingDelta: -7 };
    const render = obj => renderToStaticMarkup(React.createElement(LeaderboardStats, { entry: obj, period: 'weekly', lang: 'en' }));
    const negative = render(entry); assert.match(negative, /Score: 1234/); assert.match(negative, /Period change: \+9/); assert.match(negative, /-7/);
    assert.match(render({ ...entry, lastRatingDelta: 4 }), /\+4/); assert.match(render({ ...entry, lastRatingDelta: 0 }), />0</); assert.match(render({ ...entry, lastRatingDelta: null }), /—/);
  } finally { await vite.close(); }
});
