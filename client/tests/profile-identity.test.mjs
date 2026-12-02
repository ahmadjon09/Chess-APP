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
    assert.match(server, /bio: z\.string\(\)\.trim\(\)\.max\(500\)/);
  } finally { await vite.close(); }
});


test('bio GFM renders tables, bare URLs and safe links without unsafe protocols', async () => {
  const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { BioMarkdown } = await vite.ssrLoadModule('/src/components/common/BioMarkdown.tsx');
    const html = renderToStaticMarkup(React.createElement(BioMarkdown, { value: '| Name | Link |\n| --- | --- |\n| **Bot** | [Visit](https://example.com/a?q=1) |\n\nhttps://example.org www.example.com\n\n[bad](javascript:alert%281%29) ![hidden](https://tracker.test/x) <iframe src="https://bad.test"></iframe>' }));
    assert.match(html, /<table>/);assert.match(html, /<th>Name<\/th>/);assert.match(html, /<strong>Bot<\/strong>/);
    assert.match(html, /overflow-x-auto/);assert.match(html, /href="https:\/\/example.com\/a\?q=1"/);
    assert.match(html, /href="https:\/\/example.org"/);assert.match(html, /href="http:\/\/www.example.com"/);
    assert.match(html, /noopener noreferrer nofollow ugc/);
    assert.doesNotMatch(html, /<img|<iframe|href="javascript:/i);
  } finally { await vite.close(); }
});


test('unsaved bio preview uses public Markdown rendering and handles empty drafts', async () => {
  const vite = await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true},appType:'custom'});
  try {
    const {BioPreview}=await vite.ssrLoadModule('/src/components/common/BioPreview.tsx');
    const render=value=>renderToStaticMarkup(React.createElement(BioPreview,{value,lang:'en'}));
    assert.match(render(''),/Write a bio/);
    assert.match(render('**Unsaved** https://example.com'),/<strong>Unsaved<\/strong>/);
    assert.match(render('**Unsaved** https://example.com'),/href="https:\/\/example.com"/);
    assert.match(render('| A | B |\n| --- | --- |\n| 1 | 2 |'),/<table>/);
    assert.doesNotMatch(render('[bad](javascript:alert%281%29)'),/href="javascript:/);
    const profile=readFileSync('src/pages/ProfilePage.tsx','utf8');
    const bots=readFileSync('src/components/admin/FarzinBots.tsx','utf8');
    assert.match(profile, /<BioPreview value=\{bio\}/);
    assert.match(bots, /<BioPreview value=\{draft.bio\}/);
  } finally {await vite.close();}
});
