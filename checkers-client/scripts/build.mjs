import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Pages installs dependencies only in the configured project root. This client
// deliberately reuses ../client, so install its pinned dependencies explicitly.
const client = fileURLToPath(new URL('../../client', import.meta.url));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
for (const args of [['ci', '--include=dev', '--no-audit', '--no-fund'], ['run', 'build:checkers']]) {
  const result = spawnSync(npm, args, { cwd: client, stdio: 'inherit', env: process.env });
  if (result.error) { console.error(result.error.message); process.exit(1); }
  if (result.status !== 0) process.exit(result.status || 1);
}

await import('./verify-build.mjs');
