import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import Link from 'next/link';

export const metadata = { title: '项目来源与许可' };

export default async function Credits() {
  const [notice, license] = await Promise.all(
    ['NOTICE', 'LICENSE'].map((file) => readFile(join(process.cwd(), file), 'utf8')),
  );
  return (
    <main style={{ height: '100%', overflowY: 'auto' }}>
      <article style={{ maxWidth: 820, margin: 'auto', padding: 24, lineHeight: 1.7 }}>
        <Link href="/">← 返回小屋</Link>
        <h1>Open Agent World</h1>
        <p>星灯小屋基于 Lobe Vidol 改造。素材各自保留原作者的使用条件。</p>
        <ul>
          <li>
            <a href="/vrma/NOTICE.md">动作作者与授权</a>
          </li>
          <li>
            <a href="/environments/CREDITS.md">环境模型署名</a>
          </li>
          <li>
            <a href="/assets/villa-surfaces/SOURCES.md">别墅材质来源</a>
          </li>
        </ul>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{notice}</pre>
        <details>
          <summary>Apache License 2.0 全文</summary>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{license}</pre>
        </details>
      </article>
    </main>
  );
}
