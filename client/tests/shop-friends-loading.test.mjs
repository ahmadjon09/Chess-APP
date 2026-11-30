import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('purchase button exposes pending state and restores its ordinary label', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { PurchaseActionButton } = await vite.ssrLoadModule('/src/components/common/PurchaseConfirm.tsx');
    const render = busy => renderToStaticMarkup(React.createElement(PurchaseActionButton, { busy, label: 'Buy', loadingLabel: 'Loading', onConfirm() {} }));
    const loading = render(true);
    assert.match(loading, /disabled=""/); assert.match(loading, /aria-busy="true"/); assert.match(loading, /role="status"/); assert.match(loading, /Loading/); assert.match(loading, /animate-spin/);
    const idle = render(false); assert.match(idle, /Buy/); assert.doesNotMatch(idle, /disabled=""|animate-spin/);
  } finally { await vite.close(); }
});

test('friends sections differentiate loading, empty, failure and populated states', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { FriendsSection } = await vite.ssrLoadModule('/src/components/common/FriendsSection.tsx');
    const render = (loading, error, children = []) => renderToStaticMarkup(React.createElement(FriendsSection, { title: 'Friends', loading, error, loadingLabel: 'Loading', retryLabel: 'Retry', emptyLabel: 'No friends', onRetry() {}, children }));
    const pending = render(true, false); assert.match(pending, /aria-busy="true"/); assert.match(pending, /animate-pulse/); assert.doesNotMatch(pending, /No friends|Retry/);
    assert.match(render(false, false), /No friends/); assert.match(render(false, true), /Retry/); assert.doesNotMatch(render(false, true), /No friends/);
    assert.match(render(false, false, [React.createElement('span', { key: 'x' }, 'Alice')]), /Alice/);
  } finally { await vite.close(); }
});
