import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const heapFlag = '--max-old-space-size=6144';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const nextBin = join(root, 'node_modules/next/dist/bin/next');
const env = { ...process.env };
const existing = env.NODE_OPTIONS?.trim();
env.NODE_OPTIONS = existing ? `${existing} ${heapFlag}` : heapFlag;

const result = spawnSync(
  process.execPath,
  [heapFlag, nextBin, 'build'],
  { stdio: 'inherit', env, cwd: root },
);

process.exit(result.status ?? 1);
