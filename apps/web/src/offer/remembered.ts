import type { ItemId } from '@parity/coverage';

import { forget, recall, remember } from '../tab-storage';

/* What this tab keeps while the page is loaded again. */

export type Choice = 'accept' | 'keep';

/**
 * What the client entered so far. Agreeing to the statement is not part of it: that is done each
 * time.
 */
interface Entered {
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
  const stored = parse(recall(ENTERED), isEntered);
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

/**
 * Whether a link that stopped working was taken back after the signature. The demo can also have
 * ended.
 */
export function wasSigned(token: string): boolean {
  const stored = parse(recall(SIGNED), isSigned);
  return stored?.token === token && Date.now() < Date.parse(stored.expiresAt);
}

// Another version of the page may have stored something else under the same key.
function parse<T>(text: string | null, isValid: (value: unknown) => value is T): T | null {
  const value: unknown = text ? JSON.parse(text) : null;
  return isValid(value) ? value : null;
}

const isChoice = (value: unknown): value is Choice => value === 'accept' || value === 'keep';

function isEntered(stored: unknown): stored is Entered & { fingerprint: string } {
  if (typeof stored !== 'object' || stored === null) return false;
  if (!('fingerprint' in stored && 'name' in stored && 'note' in stored)) return false;
  if (!('wantsToSendBack' in stored && 'choices' in stored)) return false;
  const { fingerprint, name, note, wantsToSendBack, choices } = stored;
  return (
    typeof fingerprint === 'string' &&
    typeof name === 'string' &&
    typeof note === 'string' &&
    typeof wantsToSendBack === 'boolean' &&
    typeof choices === 'object' &&
    choices !== null &&
    Object.values(choices).every(isChoice)
  );
}

function isSigned(stored: unknown): stored is { token: string; expiresAt: string } {
  if (typeof stored !== 'object' || stored === null) return false;
  if (!('token' in stored && 'expiresAt' in stored)) return false;
  return typeof stored.token === 'string' && typeof stored.expiresAt === 'string';
}
