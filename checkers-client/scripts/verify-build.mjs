import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
assert.doesNotMatch(html, /client\/src|\.tsx/);
for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)[^"]*"/g)) {
  assert.ok(existsSync(path.join(dist, match[1])), `Missing bundled asset: ${match[1]}`);
}
assert.match(readFileSync(path.join(dist, '_redirects'), 'utf8'), /\/\*\s+\/index\.html\s+200/);
const cssAsset = html.match(/href="(\/assets\/[^"?]+\.css)/)?.[1];
assert.ok(cssAsset, 'No stylesheet emitted');
const css = readFileSync(path.join(dist, cssAsset), 'utf8');
assert.match(css, /\.grid-cols-8\{/);
assert.match(css, /\.apk-surface/);
assert.ok(existsSync(path.join(dist, 'icons/farzin-mark.png')), 'Shared brand assets missing');
console.log('[Pages] SPA fallback, bundles, board CSS and shared assets verified.');
