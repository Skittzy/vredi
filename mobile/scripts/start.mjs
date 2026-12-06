import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const projectRoot = resolve(mobileRoot, '..');
const apiPort = process.env.VREDI_API_PORT || '8000';
const apiUrl = `http://127.0.0.1:${apiPort}/api/health`;
const require = createRequire(import.meta.url);
const expoCli = require.resolve('expo/bin/cli');
const children = new Set();
let exiting = false;

function run(command, args, cwd) {
  const child = spawn(command, args, { cwd, env: process.env, stdio: 'inherit' });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}

function stop(code = 0) {
  if (exiting) return;
  exiting = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 300).unref();
}

async function apiIsReady() {
  try {
    const response = await fetch(apiUrl, { signal: AbortSignal.timeout(1200) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForApi() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await apiIsReady()) return true;
    await new Promise(resolveDelay => setTimeout(resolveDelay, 200));
  }
  return false;
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

let api;
if (!await apiIsReady()) {
  console.log(`Starting Vredi recognition API on port ${apiPort}...`);
  const uvicornArgs = [
    'api.main:app', '--app-dir', projectRoot, '--host', '127.0.0.1', '--port', apiPort,
  ];
  api = process.env.VREDI_PYTHON
    ? run(process.env.VREDI_PYTHON, ['-m', 'uvicorn', ...uvicornArgs], projectRoot)
    : run('uv', [
      'run', '--python', '3.12', '--with-requirements', join(projectRoot, 'requirements.txt'),
      'uvicorn', ...uvicornArgs,
    ], projectRoot);
  api.once('exit', code => {
    if (!exiting) {
      console.error(`Recognition API stopped with exit code ${code ?? 1}.`);
      stop(code || 1);
    }
  });
  if (!await waitForApi()) {
    console.error('Recognition API did not become ready. Check the Python environment.');
    stop(1);
  }
} else {
  console.log(`Using recognition API already running on port ${apiPort}.`);
}

const expo = run(process.execPath, [expoCli, 'start', ...process.argv.slice(2)], mobileRoot);
expo.once('exit', code => stop(code || 0));
