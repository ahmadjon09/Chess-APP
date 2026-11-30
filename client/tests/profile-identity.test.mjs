import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';

test('username rules match server boundaries and markdown cannot inject HTML or images', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { usernameRules } = await vite.ssrLoadModule('/src/components/common/UsernameFeedback.tsx');
    assert.equal(usernameRules('abc').length, false);
    assert.equal(usernameRules('abcd').length, true);
    assert.equal(usernameRules('a'.repeat(21)).length, false);
    assert.equal(usernameRules('user-name').characters, false);
    assert.equal(usernameRules('User_123').characters, true);
    const { BioMarkdown } = await vite.ssrLoadModule('/src/components/common/BioMarkdown.tsx');
    const html = renderToStaticMarkup(React.createElement(BioMarkdown, { value: '**bold** <script>alert(1)</script> ![bad](https://example.com/x) [link](javascript:alert(1))' }));
    assert.match(html, /<strong>bold<\/strong>/);
    assert.doesNotMatch(html, /<script|<img|href="javascript:/i);
    const server = readFileSync('../server/server.js', 'utf8');
    assert.match(server, /username: z\.string\(\)\.trim\(\)\.min\(4\)\.max\(20\)/);
    assert.match(server, /bio: z\.string\(\)\.trim\(\)\.max\(200\)/);
  } finally { await vite.close(); }
});
