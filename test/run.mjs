// Bundles the tests first, because the game's modules are written for the browser build
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
const files = ['drag', 'garage', 'showroom', 'camera', 'pad', 'track', 'voice'].map((f) => f + '.test.mjs'),
  out = path.join(os.tmpdir(), 'kaido-tests');
await build({
  entryPoints: files.map((f) => 'test/' + f),
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: out,
  outExtension: { '.js': '.mjs' },
  loader: { '.bin': 'empty' },
  logLevel: 'error',
});
process.exit(
  spawnSync(process.execPath, ['--test', ...files.map((f) => path.join(out, f))], {
    stdio: 'inherit',
  }).status ?? 1,
);
