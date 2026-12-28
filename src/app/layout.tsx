import type { ReactNode } from 'react';

import Providers from './Providers';
import StyleRegistry from './StyleRegistry';

export { default as metadata } from './metadata';
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <StyleRegistry>
          <Providers>{children}</Providers>
        </StyleRegistry>
      </body>
    </html>
  );
}
