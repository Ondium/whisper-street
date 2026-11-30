import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const runner = fileURLToPath(new URL('./run-tests.mjs', import.meta.url));
const passing = "const { test } = require('node:test'); test('real case', () => {});";
const failing = "const { test } = require('node:test'); test('bad case', () => { throw new Error('bad'); });";

function execute(t, files) {
  const cwd = mkdtempSync(join(tmpdir(), 'ws-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'test'));
  for (const [name, contents] of Object.entries(files)) {
    const path = join(cwd, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  }
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [runner], { cwd, env, encoding: 'utf8' });
}

test('runs source-backed JavaScript tests only, including nested files', (t) => {
  const result = execute(t, {
    'test/client.test.ts': '',
    'test/nested folder/tools.test.ts': '',
    'dist/test/client.test.js': passing,
    'dist/test/nested folder/tools.test.js': passing,
    'dist/test/client.test.d.ts': 'throw new Error("declaration selected");',
    'dist/test/stale.test.js': failing,
  });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /# tests 2\b/);
  assert.match(result.stdout, /# pass 2\b/);
});

test('rejects an empty source test directory even with stale output', (t) => {
  const result = execute(t, { 'dist/test/stale.test.js': passing });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No MCP TypeScript test files found/);
});

test('rejects missing compiled tests', (t) => {
  const result = execute(t, {
    'test/client.test.ts': '',
    'test/tools.test.ts': '',
    'dist/test/client.test.js': passing,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing compiled MCP test: .*tools\.test\.js/);
});

test('propagates assertion failures', (t) => {
  const result = execute(t, {
    'test/client.test.ts': '',
    'dist/test/client.test.js': failing,
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /# fail 1\b/);
});
