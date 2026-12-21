import { isDeepStrictEqual } from 'node:util';

import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientOffer, RefuseRequest, SignRequest } from '@parity/contracts';
import type { Model, QueryFilter, UpdateQuery } from 'mongoose';

import { OFFER_FORMAT } from '../database/models.js';
import type { StoredOffer, StoredPolicy } from '../database/models.js';
import { ApiException } from '../http/api.exception.js';
import { Limits, thisHour } from '../session/limits.js';
import { hash } from '../session/workspaces.js';
import { progressOf } from './progress.js';
import { fingerprint } from './snapshot.js';

const WRONG_LINKS_PER_HOUR = 300;

type Sent = StoredPolicy & { offer: StoredOffer };

/**
 * What the client can do with a link: look, sign or send it back, and nothing else. The secret in
 * the link is the only way in. It belongs to one offer, so an old link can never reach a newer
 * one.
 */
@Injectable()
export class ClientOffersService {
  constructor(
    @InjectModel('Policy') private readonly policies: Model<StoredPolicy>,
    private readonly limits: Limits,
  ) {}

  /** Returns the offer, and remembers when that happened first. */
  async open(token: string): Promise<ClientOffer> {
    // The revision stays, because nothing was decided: it must not stop what the agent is doing.
    const opened = await this.update(
      token,
      { 'offer.openedAt': { $exists: false } },
      { $set: { 'offer.openedAt': new Date() } },
    );
    return viewOf(opened ?? (await this.find(token)));
  }

  async sign(token: string, request: SignRequest): Promise<ClientOffer> {
    const { name, acknowledged } = request;
    const { offer } = await this.find(token);
    const { items } = offer.snapshot;
    if (request.fingerprint !== fingerprint(offer.snapshot)) {
      throw new ApiException(
        409,
        'OTHER_OFFER',
        'This is not the offer you were shown. Load the page again before you sign.',
      );
    }
    const asked = items.filter((item) => item.acceptedBecause !== null);
    const sorted = [...new Set(acknowledged)].toSorted();
    if (!isDeepStrictEqual(sorted, asked.map(({ finding }) => finding.itemId).toSorted())) {
      throw new ApiException(
        409,
        'NOT_ACKNOWLEDGED',
        'Check every item that you give up before you sign. Nothing was signed.',
      );
    }
    const signature = { name, fingerprint: request.fingerprint, acknowledged: sorted };
    const signed = await this.answer(token, {
      'offer.signature': { ...signature, at: new Date() },
    });
    if (signed) return viewOf(signed);

    // Already answered. The same signature again means that the first reply got lost.
    const now = await this.find(token);
    if (!now.offer.signature) throw answered(now.offer);
    const { at: _, ...first } = now.offer.signature;
    if (!isDeepStrictEqual(first, signature)) throw answered(now.offer);
    return viewOf(now);
  }

  async refuse(token: string, request: RefuseRequest): Promise<ClientOffer> {
    const { offer } = await this.find(token);
    const itemIds = offer.snapshot.items
      .filter((item) => item.acceptedBecause !== null)
      .map(({ finding }) => finding.itemId);
    // In the order of the page, and only what the client was asked to give up.
    const items = itemIds.filter((itemId) => request.items.includes(itemId));
    if (items.length !== new Set(request.items).size) {
      throw new ApiException(400, 'OTHER_ITEM', 'This offer does not ask you to give that up.');
    }
    const refusal = { items, note: request.note };
    const refused = await this.answer(token, { 'offer.sentBack': { ...refusal, at: new Date() } });
    if (refused) return viewOf(refused);

    const now = await this.find(token);
    if (!now.offer.sentBack) throw answered(now.offer);
    const { at: _, ...first } = now.offer.sentBack;
    if (!isDeepStrictEqual(first, refusal)) throw answered(now.offer);
    return viewOf(now);
  }

  /** The one answer of the client. Null when there is one already. */
  private answer(token: string, $set: NonNullable<UpdateQuery<StoredPolicy>['$set']>) {
    return this.update(
      token,
      { 'offer.signature': { $exists: false }, 'offer.sentBack': { $exists: false } },
      { $set, $inc: { revision: 1 } },
    );
  }

  private update(
    token: string,
    only: QueryFilter<StoredPolicy>,
    change: UpdateQuery<StoredPolicy>,
  ) {
    return this.policies
      .findOneAndUpdate({ ...reachedBy(token), ...only }, change, { returnDocument: 'after' })
      .lean<Sent>();
  }

  private async find(token: string): Promise<Sent> {
    const policy = await this.policies.findOne(reachedBy(token)).lean<Sent>();
    if (policy) return policy;
    // A link that works is never refused, or one visitor could lock out every client. So this does not
    // make guessing harder, which 256 random bits do. It stops pointless work on the rest.
    if (!(await this.limits.take(`wrong-links:${thisHour()}`, WRONG_LINKS_PER_HOUR))) {
      throw new ApiException(429, 'TOO_MANY_TRIES', 'Too many tries. Please wait an hour.');
    }
    throw new ApiException(
      404,
      'LINK_NOT_VALID',
      'This link does not work. It may be incomplete, withdrawn or expired. Please ask your agent for a new one.',
    );
  }
}

/** MongoDB deletes late, so the time is checked too. An outdated offer is like one that is gone. */
const reachedBy = (token: string) => ({
  'offer.tokenHash': hash(token),
  'offer.format': OFFER_FORMAT,
  expiresAt: { $gt: new Date() },
});

const answered = ({ signature }: StoredOffer) =>
  signature
    ? new ApiException(
        409,
        'ALREADY_SIGNED',
        'This was already signed, so nothing was changed. If that was not you, call your agent.',
      )
    : new ApiException(
        409,
        'ALREADY_SENT_BACK',
        'This was already sent back to your agent, so nothing was changed.',
      );

const viewOf = ({ offer, expiresAt }: Sent): ClientOffer => ({
  snapshot: offer.snapshot,
  fingerprint: fingerprint(offer.snapshot),
  ...progressOf(offer),
  expiresAt: expiresAt.toISOString(),
});
