import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const port = '18090';
const modelId = 'qwen3-vl-4b';
const base = 'http://127.0.0.1:' + port + '/v1';

async function probe(url) {
  return fetch(url, { signal: AbortSignal.timeout(1200), redirect: 'error' }).catch(() => null);
}

export async function startVision(dir, exe, env = process.env) {
  const model = join(dir, 'Qwen3VL-4B-Instruct-Q4_K_M.gguf');
  const projector = join(dir, 'mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf');
  if (env.HOUSE_VISION === 'off' || ![exe, model, projector].every(existsSync)) return;
  if (env.HOUSE_AGENT_BASE_URL && env.HOUSE_VISION !== 'local') {
    let url;
    try {
      url = new URL(env.HOUSE_AGENT_BASE_URL);
    } catch {
      return;
    }
    // A configured remote endpoint or a running local gateway always takes priority.
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return;
    if (url.origin !== new URL(base).origin && (await probe(url.origin))) return;
  }
  const running = await probe(base + '/models');
  if (running) {
    const models = await running.json().catch(() => null);
    if (!models?.data?.some((m) => m.id === modelId)) {
      console.warn('视觉服务端口被占用，保留已有配置');
      return;
    }
  }
  // Override only the child environment. Never forward the gateway's token to llama.cpp.
  env.HOUSE_AGENT_BASE_URL = base;
  env.HOUSE_AGENT_MODEL = modelId;
  env.HOUSE_AGENT_API_KEY = 'local-vision';
  if (running) return;
  console.log('正在启动本地视觉服务 · Qwen3-VL 4B');
  const child = spawn(
    exe,
    [
      '-m',
      model,
      '--mmproj',
      projector,
      '--alias',
      modelId,
      '-ngl',
      '99',
      '--host',
      '127.0.0.1',
      '--port',
      port,
      '-np',
      '1',
      '-c',
      '12288',
      '--jinja',
      '--no-webui',
      '--log-disable',
    ],
    { cwd: dir, windowsHide: true, stdio: 'inherit' },
  );
  child.on('error', (e) => console.warn('无法启动本地视觉服务', e.message));
  return child;
}
