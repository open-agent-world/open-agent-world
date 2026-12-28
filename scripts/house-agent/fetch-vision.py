"""Install the official Qwen3-VL GGUF pair in the project's private model directory."""
import concurrent.futures
import hashlib
from pathlib import Path
import time
import requests

BASE = 'https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/main/'
TARGET = Path(__file__).resolve().parents[2] / '.companion'
CHUNK = 16 * 1024 * 1024
FILES = [
    ('mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf', 453974304, '30ba2c7dd3127a4561b6cba9d13d0f711c91bdb38742e2f56d73c8cb596bd06d'),
    ('Qwen3VL-4B-Instruct-Q4_K_M.gguf', 2497281664, '66358cb18bb6b3b1b6675aa412c7a88ef01d228f481184d13668e5201c730a0a'),
]

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as src:
        for block in iter(lambda: src.read(2**20), b''):
            h.update(block)
    return h.hexdigest()

def install(name, size, sha):
    out = TARGET / name
    if out.exists():
        if digest(out) == sha:
            print(name, 'already verified')
            return
        raise RuntimeError(f'Existing model {out} has a different checksum')
    parts = TARGET / (name + '.parts')
    parts.mkdir(parents=True, exist_ok=True)

    def fetch(start):
        end = min(size, start + CHUNK) - 1
        target = parts / str(start)
        if target.exists() and target.stat().st_size == end - start + 1:
            return target
        for attempt in range(6):
            try:
                with requests.get(BASE + name + f'?download=true&part={start}', stream=True,
                                  headers={'Range': f'bytes={start}-{end}'}, timeout=(15, 70)) as r:
                    r.raise_for_status()
                    if r.headers.get('Content-Range') != f'bytes {start}-{end}/{size}':
                        raise ValueError('Incorrect byte range')
                    with target.open('wb') as dst:
                        for block in r.iter_content(2**20):
                            dst.write(block)
                if target.stat().st_size == end - start + 1:
                    return target
                raise ValueError('Short response')
            except (requests.RequestException, ValueError) as error:
                print('retry', start, type(error).__name__, str(error)[:60], flush=True)
                if attempt == 5:
                    raise
                time.sleep(2**attempt)

    print('Fetching', name, flush=True)
    tmp = out.with_suffix('.gguf.incomplete')
    with concurrent.futures.ThreadPoolExecutor(8) as pool, tmp.open('wb') as dst:
        for part in pool.map(fetch, range(0, size, CHUNK)):
            dst.write(part.read_bytes())
            print(name, round(100 * dst.tell() / size, 1), '%', flush=True)
    if digest(tmp) != sha:
        raise ValueError(f'Checksum mismatch. Remove {parts} and retry.')
    tmp.replace(out)
    for start in range(0, size, CHUNK):
        (parts / str(start)).unlink()
    parts.rmdir()
    print(name, 'verified', sha, flush=True)

if __name__ == '__main__':
    for file in FILES:
        install(*file)
