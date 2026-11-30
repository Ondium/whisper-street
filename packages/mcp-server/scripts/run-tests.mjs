import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Select compiled tests from their TypeScript sources, not Node's
// runtime-dependent discovery of everything under dist (including .d.ts).
const files = readdirSync('test', { recursive: true })
  .filter((file) => file.endsWith('.test.ts') && statSync(join('test', file)).isFile())
  .sort()
  .map((file) => join('dist', 'test', file.slice(0, -3) + '.js'));

if (files.length === 0) {
  console.error('No MCP TypeScript test files found.');
  process.exit(1);
}

for (const file of files) {
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
    console.error(`Missing compiled MCP test: ${file}`);
    process.exit(1);
  }
}

const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
if (result.error) console.error(result.error);
process.exitCode = result.status ?? 1;
