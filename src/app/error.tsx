'use client';

export default function StageError({ reset }: { reset: () => void }) {
  return (
    <main>
      <h1>小屋加载失败</h1>
      <button onClick={reset}>重试</button>
    </main>
  );
}
