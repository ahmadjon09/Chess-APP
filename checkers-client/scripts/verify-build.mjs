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
assert.ok(!existsSync(path.join(dist, '_redirects')), 'Do not emit a looping catch-all redirect; use native SPA fallback');
const worker = JSON.parse(readFileSync(new URL('../wrangler.json', import.meta.url), 'utf8'));
assert.equal(worker.assets.not_found_handling, 'single-page-application');
assert.equal(worker.assets.directory, './dist');
const cssAsset = html.match(/href="(\/assets\/[^"?]+\.css)/)?.[1];
assert.ok(cssAsset, 'No stylesheet emitted');
const css = readFileSync(path.join(dist, cssAsset), 'utf8');
assert.match(css, /\.grid-cols-8\{/);
assert.match(css, /\.apk-surface/);
assert.ok(existsSync(path.join(dist, 'icons/farzin-mark.png')), 'Shared brand assets missing');
console.log('[Pages] Native SPA fallback, bundles, board CSS and shared assets verified.');
