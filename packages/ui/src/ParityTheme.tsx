import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import { antTheme, cssVariables } from './tokens';

/** Wrap the app once. Pair with `@parity/ui/styles.css`. */
export function ParityTheme({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider theme={antTheme}>
      <div className="parity" style={cssVariables}>
        {children}
      </div>
    </ConfigProvider>
  );
}
