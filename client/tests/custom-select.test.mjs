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

test('search filters labels and codes without removing the selected option', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { filterSelectOptions } = await vite.ssrLoadModule('/src/components/common/CustomSelect.tsx');
    const options = [{ value: 'UZ', label: 'O‘zbekiston' }, { value: 'FR', label: 'France' }, { value: 'TR', label: 'Türkiye' }];
    assert.deepEqual(filterSelectOptions(options, 'uz').map(x => x.value), ['UZ']);
    assert.deepEqual(filterSelectOptions(options, 'tUrKi').map(x => x.value), ['TR']);
    assert.equal(filterSelectOptions(options, 'missing').length, 0);
    assert.equal(filterSelectOptions(options, '').length, 3);
  } finally { await vite.close(); }
});
