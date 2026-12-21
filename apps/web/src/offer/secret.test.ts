import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { takeSecret } from './secret';

beforeEach(() => {
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const visit = (address: string) => {
  history.replaceState(null, '', address);
  return takeSecret();
};

it('takes the secret out of the address, and still has it after a reload', () => {
  const entries = history.length;
  expect(visit('/offer#first')).toBe('first');
  expect(location.href).toMatch(/\/offer$/);
  expect(history.length).toBe(entries);
  expect(takeSecret()).toBe('first');
});

it('uses the link that was opened last in this tab', () => {
  visit('/offer#first');
  expect(visit('/offer#second')).toBe('second');
  expect(takeSecret()).toBe('second');
});

it('has none when the page was opened without a link', () => {
  expect(visit('/offer')).toBe('');
});

it('leaves it in the address when the browser stores nothing, so that a reload works', () => {
  const blocked = () => {
    throw new DOMException('blocked', 'SecurityError');
  };
  vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  expect(visit('/offer#first')).toBe('first');
  expect(location.hash).toBe('#first');
  expect(visit('/offer')).toBe('');
});
