import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// Exercise the actual shared component used by profiles, player bars and lists.
test('equipped frame renders as an image overlay without adding a default border', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { AvatarWithFrame, UserIdentity } = await vite.ssrLoadModule('/src/components/common/UserIdentity.tsx');
    const frame = { imageUrl: '/frames/registan-gold.png', frameShape: 'rectangular' };
    const withFrame = renderToStaticMarkup(React.createElement(AvatarWithFrame, { displayName: 'Player', avatarUrl: '/avatar.png', frame }));
    assert.match(withFrame, /src="\/frames\/registan-gold\.png"/);
    assert.match(withFrame, /pointer-events-none absolute inset-0/);
    assert.match(withFrame, /inset-\[1px\]/);
    assert.match(withFrame, /src="\/avatar\.png"/);
    const withoutFrame = renderToStaticMarkup(React.createElement(AvatarWithFrame, { displayName: 'Player', avatarUrl: '/avatar.png' }));
    assert.doesNotMatch(withoutFrame, /registan-gold|border-2/);
    const identity = renderToStaticMarkup(React.createElement(UserIdentity, { displayName: 'Player', frame }));
    assert.match(identity, /src="\/frames\/registan-gold\.png"/);
  } finally { await vite.close(); }
});
