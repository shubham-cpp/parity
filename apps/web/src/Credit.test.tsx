import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { Credit } from './Credit';

afterEach(cleanup);

it('links to the code only when the build knows its address', () => {
  render(<Credit source={null} />);
  screen.getByText('Built by Shubham Pawar.');
  expect(screen.queryByRole('link')).toBeNull();
  cleanup();
  render(<Credit source="https://example.com/code" />);
  expect(screen.getByRole('link', { name: 'Source code' }).getAttribute('href')).toBe(
    'https://example.com/code',
  );
});
