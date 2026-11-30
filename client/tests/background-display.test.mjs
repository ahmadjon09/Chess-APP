import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import fs from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('backgrounds fit the viewport and previews without stretching or cropping', async () => {
  const css = fs.readFileSync('src/index.css', 'utf8');
  assert.match(css, /\.farzin-scene::before\s*\{[^}]*position:\s*fixed/);
  assert.match(css, /background-size:\s*100% 100%,\s*contain/);
  assert.match(css, /background-repeat:\s*no-repeat/);
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { BackgroundImage } = await vite.ssrLoadModule('/src/components/common/BackgroundImage.tsx');
    const html = renderToStaticMarkup(React.createElement(BackgroundImage, { src: '/original.jpg', fit: 'contain', label: 'background' }));
    assert.match(html, /background-size:contain/); assert.match(html, /original\.jpg/);
  } finally { await vite.close(); }
});
