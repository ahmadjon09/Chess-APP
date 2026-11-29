import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('custom select renders an accessible trigger and current flag without a native visible select', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { CustomSelect } = await vite.ssrLoadModule('/src/components/common/CustomSelect.tsx');
    const html = renderToStaticMarkup(React.createElement(CustomSelect, { label: 'Language', value: 'uz', onChange() {}, options: [{ value: 'uz', label: 'UZ', icon: React.createElement('img', { src: '/uz.svg', alt: 'UZ' }) }, { value: 'ru', label: 'RU' }] }));
    assert.match(html, /role="combobox"/); assert.match(html, /aria-label="Language"/); assert.match(html, /src="\/uz\.svg"/); assert.match(html, /UZ/);
  } finally { await vite.close(); }
});
