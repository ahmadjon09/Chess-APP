import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });

test('result delay is deduplicated and cancellable for rematch, navigation and early open', async () => {
  const { createResultTimer, RESULT_DELAY_MS } = await vite.ssrLoadModule('/src/utils/gameResult.ts');
  let jobs = new Map(), id = 0, count = 0;
  const timers = { setTimeout(fn, delay) { const key = ++id; jobs.set(key, { fn, delay }); return key; }, clearTimeout(key) { jobs.delete(key); } };
  const result = createResultTimer(() => count++, timers);
  result.schedule(); result.schedule();
  assert.equal(jobs.size, 1); assert.equal([...jobs.values()][0].delay, 3000); assert.equal(RESULT_DELAY_MS, 3000);
  result.cancel(); assert.equal(jobs.size, 0); assert.equal(count, 0);
  result.schedule(); const [key, task] = [...jobs][0]; jobs.delete(key); task.fn(); assert.equal(count, 1);
  result.schedule(); assert.equal(jobs.size, 1); result.cancel(); assert.equal(jobs.size, 0);
});

test('rating result shows authoritative changes, legacy deltas and no fake offline change', async () => {
  const { RatingResult } = await vite.ssrLoadModule('/src/components/common/RatingResult.tsx');
  const win = renderToStaticMarkup(React.createElement(RatingResult, { rating: 1000, change: { before: 1200, after: 1216 } }));
  assert.match(win, /1200/); assert.match(win, /1216/); assert.match(win, /\+16/); assert.match(win, /result-rating-delta/);
  const loss = renderToStaticMarkup(React.createElement(RatingResult, { rating: 1200, change: { before: 1200, after: 1183 } }));
  assert.match(loss, /-17/); assert.match(loss, /text-rose-500/);
  const draw = renderToStaticMarkup(React.createElement(RatingResult, { rating: 1200, change: { before: 1200, after: 1200 } }));
  assert.match(draw, /result-rating-delta/); assert.doesNotMatch(draw, /\+0/);
  const guest = renderToStaticMarkup(React.createElement(RatingResult, { rating: 1200 }));
  assert.doesNotMatch(guest, /result-rating-delta/);
  const legacy = renderToStaticMarkup(React.createElement(RatingResult, { rating: 1200, delta: -3 }));
  assert.match(legacy, /-3/); assert.match(legacy, /1200/);
});

test.after(async () => { await vite.close(); });
