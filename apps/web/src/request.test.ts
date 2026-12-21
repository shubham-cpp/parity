import { expect, it, vi } from 'vitest';

import { send } from './request';

const answer = (body: string, type: string) => {
  const reply = new Response(body, { status: 429, headers: { 'Content-Type': type } });
  vi.stubGlobal('fetch', () => Promise.resolve(reply));
};

it('asks the user to wait when the host refuses a request in plain text', async () => {
  answer('Too Many Requests', 'text/plain; charset=utf-8');
  await expect(send('samples')).rejects.toMatchObject({
    status: 429,
    message: 'Too many requests in a short time. Wait a minute and try again.',
  });
});

it('shows the reason when the API itself refuses', async () => {
  answer('{"error":{"code":"BUSY","message":"Too many demos."}}', 'application/json');
  await expect(send('demo')).rejects.toMatchObject({
    status: 429,
    message: 'Too many demos.',
    code: 'BUSY',
  });
});
