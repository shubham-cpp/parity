import type { ItemId } from '@parity/coverage';
import { forget, recall, remember } from '../tab-storage';

/* What this tab keeps while the page is loaded again. */

export type Choice = 'accept' | 'keep';

/** What the client entered so far. Agreeing to the statement is not part of it: that is done each time. */
export interface Entered {
  choices: Partial<Record<ItemId, Choice>>;
  name: string;
  note: string;
  wantsToSendBack: boolean;
}

const ENTERED = 'client-offer:entered';
const SIGNED = 'client-offer:signed';

const nothing: Entered = { choices: {}, name: '', note: '', wantsToSendBack: false };

/** Only for exactly this offer. In another one the same item may mean something else. */
export function enteredFor(fingerprint: string): Entered {
  const stored = parse(recall(ENTERED)) as (Entered & { fingerprint: string }) | null;
  return stored?.fingerprint === fingerprint ? stored : nothing;
}

export const rememberEntered = (fingerprint: string, entered: Entered) =>
  remember(ENTERED, JSON.stringify({ ...entered, fingerprint }));

export const forgetEntered = () => {
  forget(ENTERED);
};

/** This tab showed a signature, which the agent can still undo by taking the offer back. */
export const rememberSigned = (token: string, expiresAt: string) =>
  remember(SIGNED, JSON.stringify({ token, expiresAt }));

/** A bound policy cannot be taken back. */
export const forgetSigned = () => {
  forget(SIGNED);
};

/** Whether a link that stopped working was taken back after the signature. The demo can also have ended. */
export function wasSigned(token: string): boolean {
  const stored = parse(recall(SIGNED)) as { token: string; expiresAt: string } | null;
  return stored?.token === token && Date.now() < Date.parse(stored.expiresAt);
}

const parse = (text: string | null): unknown => (text ? JSON.parse(text) : null);
