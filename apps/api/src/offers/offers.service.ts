import { randomBytes, randomInt } from 'node:crypto';

import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Carrier } from '@parity/carriers';
import { startDays } from '@parity/contracts';
import type { Offer, OfferView, SendRequest, SentView } from '@parity/contracts';
import { canBind } from '@parity/coverage';
import type { Model } from 'mongoose';

import { caseChanged, Cases, locked, ownedBy } from '../cases/cases.js';
import { carrierIn, CARRIERS } from '../comparison/carriers.js';
import { isOutdated, OFFER_FORMAT } from '../database/models.js';
import type { Refusal, StoredOffer, StoredPolicy, Workspace } from '../database/models.js';
import { ApiException } from '../http/api.exception.js';
import { hash } from '../session/workspaces.js';
import { progressOf } from './progress.js';
import { contentOf, describeNow, fingerprint, previousOf } from './snapshot.js';

/** One case, as the agent's page showed it. */
interface Shown {
  workspace: Workspace;
  policyId: string;
  revision: number;
}

/**
 * What the agent does with an offer: send it, take it back, bind it. The offer is part of the case,
 * so each step is one update that only works on the state it was decided on. The client's steps are
 * in `ClientOffersService`.
 */
@Injectable()
export class OffersService {
  private readonly logger = new Logger(OffersService.name);

  constructor(
    @InjectModel('Policy') private readonly policies: Model<StoredPolicy>,
    @Inject(CARRIERS) private readonly carriers: readonly Carrier[],
    private readonly cases: Cases,
  ) {}

  async get(workspace: Workspace, policyId: string): Promise<OfferView> {
    return this.viewOf(await this.cases.find(workspace, policyId));
  }

  /** Stores what the client will see, and returns the secret of the link this one time. */
  async send(shown: Shown, request: SendRequest): Promise<SentView> {
    const { carrierId, startsOn, message } = request;
    const { workspace, policyId, revision } = shown;
    const carrier = carrierIn(this.carriers, carrierId);
    const policy = await this.cases.find(workspace, policyId);
    if (policy.offer) throw locked(policy.offer);
    if (policy.revision !== revision) throw caseChanged();
    const { first, last } = startDays();
    if (startsOn < first || startsOn > last) {
      throw new ApiException(
        400,
        'START_NOT_POSSIBLE',
        'The new policy can start today or up to 90 days from now. Choose another day.',
      );
    }
    const client = this.cases.clientOf(policy);
    const now = describeNow(policy, client, carrier, {
      startsOn,
      sentAt: new Date().toISOString(),
      message,
      previous: null,
    });
    const decision = now && canBind(now.review);
    const isReady =
      decision &&
      !decision.allowed &&
      // Only the client can settle these two.
      decision.blocks.every(
        ({ rule }) => rule === 'not_signed' || rule === 'loss_not_acknowledged',
      );
    if (!isReady) {
      throw new ApiException(
        409,
        'NOT_READY',
        `The quote from ${carrier.name} still has something to resolve, so it cannot be sent.`,
      );
    }
    const { refusals = [] } = policy;
    if (isRefused(refusals, contentOf(now.snapshot), message)) {
      throw new ApiException(
        409,
        'UNCHANGED_SINCE_REFUSAL',
        'The client sent back exactly this offer, so it was not sent again. Restore what they want to keep, change the quote or a reason, or write them an answer. Then send it.',
      );
    }
    const previous = previousOf(refusals.at(-1), now.snapshot.items);
    const token = randomBytes(32).toString('base64url');
    const offer: StoredOffer = {
      format: OFFER_FORMAT,
      tokenHash: hash(token),
      snapshot: { ...now.snapshot, previous },
    };
    const stored = await this.update(shown, { $set: { offer } });
    if (!stored) throw caseChanged();
    return { ...this.viewOf(stored), token };
  }

  /** Ends the link and any signature, and unlocks the case. Doing it again changes nothing. */
  async takeBack(shown: Shown): Promise<OfferView> {
    const { workspace, policyId, revision } = shown;
    const policy = await this.cases.find(workspace, policyId);
    const { offer } = policy;
    if (!offer) return this.viewOf(policy);
    if (offer.bound) throw locked(offer);
    // The client may have signed since. The agent has to see that before throwing it away.
    if (policy.revision !== revision) throw caseChanged();
    const refusal = refusalOf(offer);
    const stored = await this.update(shown, {
      $unset: { offer: 1 },
      ...(refusal && { $push: { refusals: refusal } }),
    });
    if (!stored) throw caseChanged();
    return this.viewOf(stored);
  }

  /**
   * Binds exactly what was signed. Everything is worked out again from the stored case. If that
   * does not give the same fingerprint, for example because a release changed a rate, nothing is
   * bound.
   */
  async bind(shown: Shown): Promise<OfferView> {
    const { workspace, policyId, revision } = shown;
    const policy = await this.cases.find(workspace, policyId);
    const { offer } = policy;
    if (offer?.bound) return this.viewOf(policy); // the reply got lost, or somebody was first
    if (!offer || policy.revision !== revision) throw caseChanged();
    if (isOutdated(offer)) {
      throw new ApiException(
        409,
        'OFFER_OUTDATED',
        'Parity was updated after this offer was sent, so it cannot be bound. Take it back and send it again.',
      );
    }
    const [block] = this.blocksOf(policy, offer);
    if (block) throw new ApiException(409, block.toUpperCase(), blockMessages[block]);

    const bound = { policyNumber: newPolicyNumber(), at: new Date() };
    const stored = await this.update(shown, { $set: { 'offer.bound': bound } });
    if (stored) return this.viewOf(stored);
    const now = await this.cases.find(workspace, policyId);
    if (!now.offer?.bound) throw caseChanged();
    return this.viewOf(now); // another request bound it at the same moment
  }

  /** Works only on the state that the agent saw. Null when something else came first. */
  private update(
    { workspace, policyId, revision }: Shown,
    { $set, ...others }: { $set?: object; $unset?: object; $push?: object },
  ) {
    return this.policies
      .findOneAndUpdate(
        { ...ownedBy(workspace, policyId), revision },
        { $set: { ...$set, revision: revision + 1 }, ...others },
        { returnDocument: 'after' },
      )
      .lean<StoredPolicy>();
  }

  private blocksOf(policy: StoredPolicy, offer: StoredOffer): Offer['blocks'] {
    if (offer.bound) return [];
    const { signature, snapshot } = offer;
    const carrier = this.carriers.find(({ id }) => id === snapshot.carrier.id);
    const now = carrier && this.tryDescribe(policy, carrier, snapshot);
    const blocks: Offer['blocks'] = [];
    if (snapshot.startsOn < startDays().first) blocks.push('start_passed');
    if (!signature) blocks.push('not_signed');
    if (!now || now.review.fingerprint !== fingerprint(snapshot)) blocks.push('quote_changed');
    else if (signature && !canBind({ ...now.review, signature }).allowed) {
      blocks.push('not_signed'); // it does not cover everything, so it is no signature
    }
    return blocks;
  }

  /** A case or a carrier that fails must not hide the offer. It only cannot be bound then. */
  private tryDescribe(policy: StoredPolicy, carrier: Carrier, sent: StoredOffer['snapshot']) {
    try {
      return describeNow(policy, this.cases.clientOf(policy), carrier, sent);
    } catch (error) {
      this.logger.error(
        `An offer of ${carrier.id} could not be worked out again`,
        error instanceof Error ? error.stack : '',
      );
      return null;
    }
  }

  private viewOf(policy: StoredPolicy): OfferView {
    const { offer } = policy;
    return {
      ...this.cases.refOf(policy),
      offer:
        offer && !isOutdated(offer)
          ? {
              snapshot: offer.snapshot,
              ...progressOf(offer),
              openedAt: offer.openedAt?.toISOString() ?? null,
              blocks: this.blocksOf(policy, offer),
            }
          : null,
    };
  }
}

/** What stays of an offer that is taken back, if the client had sent it back. */
function refusalOf(offer: StoredOffer): Refusal | null {
  const { snapshot, sentBack } = offer;
  if (!sentBack || isOutdated(offer)) return null;
  return {
    carrier: snapshot.carrier,
    items: snapshot.items
      .filter(({ finding }) => sentBack.items.includes(finding.itemId))
      .map(({ finding: { itemId }, words: { label, offered } }) => ({
        itemId,
        label,
        was: offered,
      })),
    note: sentBack.note,
    at: sentBack.at,
    content: contentOf(snapshot),
    message: snapshot.message,
  };
}

/** Whether the client would be asked the same thing again, with nothing new said about it. */
function isRefused(refusals: Refusal[], content: string, message: string | null): boolean {
  const same = refusals.filter((refusal) => refusal.content === content);
  return same.some((refusal) => message === null || refusal.message === message);
}

const blockMessages: Record<Offer['blocks'][number], string> = {
  not_signed: 'The client has not signed this yet.',
  start_passed:
    'The day on which the new policy starts is over, so it cannot be bound. Take the offer back and send it again with a later day.',
  quote_changed:
    'The quote is no longer the one that was sent, so it cannot be bound. Take the offer back, check the quote and send it again.',
};

/** Starts with DEMO, so that nobody can take it for the number of a real policy. */
const newPolicyNumber = () => `DEMO-${String(randomInt(1e8)).padStart(8, '0')}`;
