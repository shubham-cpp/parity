import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';

import { antTheme, rootCss } from './tokens';

/** Wrap the app once. Pair with `@parity/ui/styles.css`. */
export function ParityTheme({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider theme={antTheme}>
      {/* React moves this to <head>. On :root it also reaches dialogs and menus attached to <body>. */}
      <style href="parity-theme" precedence="default">
        {rootCss}
      </style>
      {children}
    </ConfigProvider>
  );
}
