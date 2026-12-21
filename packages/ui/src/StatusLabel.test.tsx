import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { ParityTheme, StatusLabel } from './index';

afterEach(cleanup);

it('states the status in text and keeps the icon out of the accessible name', () => {
  render(
    <ParityTheme>
      <StatusLabel tone="bad">Not reachable</StatusLabel>
    </ParityTheme>,
  );
  expect(screen.getByText('Not reachable')).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});
