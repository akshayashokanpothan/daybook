import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../public', import.meta.url).pathname;

test('everything the app needs to open without internet is kept, and exists', () => {
  const [, list] = readFileSync(`${root}/sw.js`, 'utf8').match(/const SHELL = \[([^\]]+)\]/);
  const shell = [...list.matchAll(/'([^']+)'/g)].map(([, path]) => path);
  for (const path of shell) readFileSync(root + (path.endsWith('/') ? `${path}index.html` : path)); // one missing file would stop the whole install
  for (const file of readdirSync(`${root}/v2`).filter((name) => name !== 'index.html')) assert.ok(shell.includes(`/v2/${file}`), `${file} is not in SHELL`);
});
