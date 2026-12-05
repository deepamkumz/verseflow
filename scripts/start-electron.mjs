import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import * as path from 'node:path';

const require = createRequire(import.meta.url);
const electronPath = require('electron');
const rootDir = path.resolve(import.meta.dirname, '..');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, [rootDir], {
  stdio: 'inherit',
  env,
  windowsHide: false
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
