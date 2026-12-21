import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { answersFor, overlaps } from '@parity/carriers';
import type { Carrier, Endorsement } from '@parity/carriers';
import type { QuotesView, ReviewItem, ReviewView } from '@parity/contracts';
import { canBeAccepted } from '@parity/coverage';
import type { ItemId, Value } from '@parity/coverage';

import { Cases } from '../cases/cases.js';
import type { Decisions, StoredPolicy, Workspace } from '../database/models.js';
import { ApiException } from '../http/api.exception.js';
import { carrierIn, CARRIERS } from './carriers.js';
import { decisionsOf, evaluate, reviewOf, summaryOf } from './evaluate.js';
import type { Client } from './evaluate.js';

/** One carrier's quote for one policy, as the page showed it. */
interface Shown {
  workspace: Workspace;
  policyId: string;
  carrierId: string;
  revision: number;
}

/** The quotes for a policy, and what the agent decides about each. Looking at one stores nothing. */
@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    @Inject(CARRIERS) private readonly carriers: readonly Carrier[],
    private readonly cases: Cases,
  ) {}

  async quotes(workspace: Workspace, policyId: string): Promise<QuotesView> {
    const policy = await this.cases.find(workspace, policyId);
    const client = this.cases.clientOf(policy);
    const quotes = this.carriers.map((carrier) => ({
      carrier: { id: carrier.id, name: carrier.name },
      result: this.tryOne(carrier, () => {
        const evaluated = evaluate(carrier, client, decisionsOf(policy, carrier));
        return evaluated.status === 'quoted' ? summaryOf(carrier, client, evaluated) : evaluated;
      }),
    }));
    // By name, so that the place in the list says nothing about a quote.
    quotes.sort((a, b) => a.carrier.name.localeCompare(b.carrier.name));
    return { ...this.cases.refOf(policy), quotes };
  }

  async get(workspace: Workspace, policyId: string, carrierId: string): Promise<ReviewView> {
    const policy = await this.cases.find(workspace, policyId);
    const client = this.cases.clientOf(policy);
    return this.viewOf(policy, client, carrierIn(this.carriers, carrierId));
  }

  addEndorsement(shown: Shown, endorsementId: string): Promise<ReviewView> {
    return this.change(shown, ({ endorsements }, carrier, { result }) => {
      const added = endorsementOf(carrier, endorsementId);
      if (result.status !== 'quoted') throw noQuote(carrier);
      // It takes the place of those that set the same item.
      const kept = carrier.endorsements.filter(
        (other) => endorsements.includes(other.id) && !overlaps(other, added),
      );
      return { endorsements: [...kept, added].map(({ id }) => id) };
    });
  }

  removeEndorsement(shown: Shown, endorsementId: string): Promise<ReviewView> {
    return this.change(shown, ({ endorsements }, carrier) => {
      const removed = endorsementOf(carrier, endorsementId);
      return { endorsements: endorsements.filter((id) => id !== removed.id) };
    });
  }

  accept(shown: Shown, itemId: ItemId, reason: string): Promise<ReviewView> {
    return this.change(shown, ({ accepted }, carrier, view) => {
      const { finding } = itemOf(carrier, view, itemId);
      if (!canBeAccepted(finding)) {
        throw new ApiException(
          409,
          'NOTHING_TO_ACCEPT',
          finding.result === 'unclear'
            ? 'The quote does not state this value, so nobody can accept it. Supply the value first.'
            : 'Nothing is lost here, so there is nothing to accept.',
        );
      }
      return { accepted: { ...accepted, [itemId]: { reason, finding } } };
    });
  }

  withdraw(shown: Shown, itemId: ItemId): Promise<ReviewView> {
    return this.change(shown, ({ accepted }) => ({ accepted: without(accepted, itemId) }));
  }

  async supply(shown: Shown, itemId: ItemId, value: Value): Promise<ReviewView> {
    if (value.status === 'unknown') {
      throw new ApiException(400, 'NO_VALUE', 'Enter the value that the carrier gave.');
    }
    return this.change(shown, ({ supplied }, carrier, view, client) => {
      if (!itemOf(carrier, view, itemId).canSupply) {
        throw new ApiException(
          409,
          'ALREADY_STATED',
          'The carrier states this value itself, so it cannot be supplied.',
        );
      }
      const answers = answersFor(carrier, client.form);
      return { supplied: { ...supplied, [itemId]: { value, answers } } };
    });
  }

  removeSupplied(shown: Shown, itemId: ItemId): Promise<ReviewView> {
    return this.change(shown, ({ supplied }) => ({ supplied: without(supplied, itemId) }));
  }

  /** `change` gets the decisions, and the review that they are about. */
  private async change(
    { workspace, policyId, carrierId, revision }: Shown,
    change: (
      decisions: Decisions,
      carrier: Carrier,
      view: ReviewView,
      client: Client,
    ) => Partial<Decisions>,
  ): Promise<ReviewView> {
    const carrier = carrierIn(this.carriers, carrierId);
    const policy = await this.cases.change(workspace, policyId, revision, (now) => {
      const client = this.cases.clientOf(now);
      const decisions = decisionsOf(now, carrier);
      const changed = change(decisions, carrier, this.viewOf(now, client, carrier), client);
      return { reviews: { ...now.reviews, [carrier.id]: { ...decisions, ...changed } } };
    });
    return this.viewOf(policy, this.cases.clientOf(policy), carrier);
  }

  private viewOf(policy: StoredPolicy, client: Client, carrier: Carrier): ReviewView {
    const result = this.tryOne(carrier, () => {
      const evaluated = evaluate(carrier, client, decisionsOf(policy, carrier));
      return evaluated.status === 'quoted' ? reviewOf(carrier, client, evaluated) : evaluated;
    });
    const returned = policy.offer ? undefined : policy.refusals?.at(-1);
    return {
      ...this.cases.refOf(policy),
      carrier: { id: carrier.id, name: carrier.name },
      returned: returned
        ? {
            carrier: returned.carrier.name,
            items: returned.items.map(({ itemId }) => itemId),
            note: returned.note,
          }
        : null,
      result,
    };
  }

  /** A fault in one carrier must not hide the quotes of the others. */
  private tryOne<T>(carrier: Carrier, run: () => T) {
    try {
      return run();
    } catch (error) {
      this.logger.error(`Quoting ${carrier.id} failed`, error instanceof Error ? error.stack : '');
      return { status: 'failed' as const };
    }
  }
}

function endorsementOf(carrier: Carrier, endorsementId: string): Endorsement {
  const found = carrier.endorsements.find(({ id }) => id === endorsementId);
  if (!found) throw new NotFoundException(`${carrier.name} has no such endorsement`);
  return found;
}

function itemOf(carrier: Carrier, { result }: ReviewView, itemId: ItemId): ReviewItem {
  const item =
    result.status === 'quoted' && result.items.find(({ finding }) => finding.itemId === itemId);
  if (!item) throw noQuote(carrier);
  return item;
}

const without = <T>(
  decided: { readonly [I in ItemId]?: T },
  itemId: ItemId,
): { [I in ItemId]?: T } =>
  Object.fromEntries(Object.entries(decided).filter(([id]) => id !== itemId));

const noQuote = ({ name }: Carrier) =>
  new ApiException(409, 'NO_QUOTE', `${name} gives no quote with the answers as they are now.`);
