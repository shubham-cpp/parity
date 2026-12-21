import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { StatusLabel } from './StatusLabel';

afterEach(cleanup);

it('states the status in text and keeps the icon out of the accessible name', () => {
  render(<StatusLabel tone="bad">Not reachable</StatusLabel>);
  expect(screen.getByText('Not reachable')).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});
