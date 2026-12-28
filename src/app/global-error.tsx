'use client';

import StageError from './error';

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="zh-CN">
      <body>
        <StageError reset={reset} />
      </body>
    </html>
  );
}
