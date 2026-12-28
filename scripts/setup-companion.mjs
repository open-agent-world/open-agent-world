import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32' || process.arch !== 'x64')
  throw new Error('此安装包适用于 Windows x64。其他系统请配置 COMPANION_BASE_URL。');
const dir = fileURLToPath(new URL('../.companion/', import.meta.url));
mkdirSync(dir, { recursive: true });

async function install(url, filename, sha256) {
  const destination = join(dir, filename);
  const download = !existsSync(destination);
  const path = download ? destination + '.part' : destination;
  if (download)
    execFileSync('curl.exe', ['--fail', '--location', '--retry', '3', '--output', path, url], {
      stdio: 'inherit',
      windowsHide: true,
    });
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (hash.digest('hex') !== sha256) throw new Error(filename + ' 校验失败，请检查 ' + path);
  if (download) renameSync(path, destination);
  console.log('已验证', filename);
}
await install(
  'https://github.com/ggml-org/llama.cpp/releases/download/b13644/llama-b13644-bin-win-vulkan-x64.zip',
  'llama.zip',
  'b11d217d97d09ababc9d4bdb38e3cb38b8cfd71680deb4918c99f227faad51ce',
);
await install(
  'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/Qwen3-4B-Q4_K_M.gguf',
  'qwen3-4b.gguf',
  '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5',
);
const llama = join(dir, 'llama');
if (!existsSync(join(llama, 'llama-server.exe'))) {
  mkdirSync(llama, { recursive: true });
  execFileSync('tar.exe', ['-xf', join(dir, 'llama.zip'), '-C', llama], {
    stdio: 'inherit',
    windowsHide: true,
  });
}
console.log('本地模型准备完毕，运行 npm run dev 启动小屋。');
