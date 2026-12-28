'use client';

import { ThemeProvider } from '@lobehub/ui';
import zhCN from 'antd/locale/zh_CN';
import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';

import '@/locales';
import { GlobalStyle } from '@/styles';

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider themeMode="auto">
      <ConfigProvider locale={zhCN}>
        <GlobalStyle />
        {children}
      </ConfigProvider>
    </ThemeProvider>
  );
}
