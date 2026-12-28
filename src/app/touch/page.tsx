'use client';

import Link from 'next/link';
import Touch from './index';

export default function TouchPage() {
  return (
    <main style={{ maxWidth: 1100, margin: 'auto', padding: 24, height: '100%', overflow: 'auto' }}>
      <Link href="/">← 返回小屋</Link>
      <h1>自定义触摸动作</h1>
      <Touch />
    </main>
  );
}
