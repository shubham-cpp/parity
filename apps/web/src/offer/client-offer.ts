import type { ClientOffer, RefuseRequest, SignRequest } from '@parity/contracts';
import { json, send } from '../request';

/** The secret goes into a header, because addresses end up in logs. */
async function ask(token: string, path: string, body: object): Promise<ClientOffer> {
  const { headers, ...init } = json('POST', body);
  const reply = await send(path, {
    ...init,
    headers: { ...headers, Authorization: `Bearer ${token}` },
  });
  return reply as ClientOffer; // our own API, whose tests check the shape
}

export const openOffer = (token: string) => ask(token, 'client-offer', {});

export const signOffer = (token: string, request: SignRequest) =>
  ask(token, 'client-offer/signature', request);

export const refuseOffer = (token: string, request: RefuseRequest) =>
  ask(token, 'client-offer/refusal', request);
