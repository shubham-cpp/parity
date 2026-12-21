import type { ClientOffer, RefuseRequest, SignRequest } from '@parity/contracts';

import type { Json } from '../request';
import { json, send } from '../request';

/** The secret goes into a header, because addresses end up in logs. */
function ask(token: string, path: string, body: Json) {
  const { headers, ...init } = json('POST', body);
  return send<ClientOffer>(path, {
    ...init,
    headers: { ...headers, Authorization: `Bearer ${token}` },
  });
}

export const openOffer = (token: string) => ask(token, 'client-offer', {});

export const signOffer = (token: string, request: SignRequest) =>
  ask(token, 'client-offer/signature', request);

export const refuseOffer = (token: string, request: RefuseRequest) =>
  ask(token, 'client-offer/refusal', request);
