/** Start the local model alongside Next, if the optional Windows package is installed. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startVision } from './house-agent/vision.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(root, process.argv[2] !== 'start');

const dir = join(root, '.companion');
const exe = join(dir, 'llama', 'llama-server.exe');
const model = join(dir, 'qwen3-4b.gguf');
const mode = process.argv[2];
let llm;
if (!process.env.COMPANION_BASE_URL && existsSync(exe) && existsSync(model)) {
  const running = await fetch('http://127.0.0.1:18089/health', {
    signal: AbortSignal.timeout(1100),
  }).catch(() => undefined);
  if (!running) {
    llm = spawn(
      exe,
      [
        '-m',
        model,
        '--alias',
        'qwen3-4b',
        '-ngl',
        '99',
        '--host',
        '127.0.0.1',
        '--port',
        '18089',
        '-np',
        '1',
        '-c',
        '8192',
        '--reasoning',
        'off',
        '--no-webui',
        '--log-disable',
      ],
      { cwd: dir, windowsHide: true, stdio: 'inherit' },
    );
    llm.on('error', (e) => console.warn('无法启动本地模型', e.message));
    console.log('正在启动本地对话服务 · Qwen3 4B');
  }
}
const vision = await startVision(dir, exe);
if (mode !== 'model') {
  const args = process.argv.slice(3);
  if (!args.some((arg) => arg === '-H' || arg === '--hostname' || arg.startsWith('--hostname='))) {
    args.push('--hostname', '127.0.0.1');
  }
  const app = spawn(process.execPath, [require.resolve('next/dist/bin/next'), mode, ...args], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  app.on('exit', (code) => {
    llm?.kill();
    vision?.kill();
    process.exitCode = code ?? 0;
  });
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.once(signal, () => {
      app.kill();
      llm?.kill();
      vision?.kill();
    });
} else if (!llm && !vision) {
  console.log('服务已在运行、已配置外部模型，或尚未安装本地文件。');
}
