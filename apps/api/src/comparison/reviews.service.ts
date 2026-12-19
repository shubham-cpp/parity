import { isDeepStrictEqual } from 'node:util';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { overlaps, type Carrier, type Endorsement } from '@parity/carriers';
import type { QuotesView, ReviewItem, ReviewView } from '@parity/contracts';
import type { Acceptance, ItemId, Value } from '@parity/coverage';
import type { Model, UpdateQuery } from 'mongoose';
import type { StoredReview, Workspace } from '../database/models.js';
import { upsert } from '../database/upsert.js';
import { ApiException } from '../http/api.exception.js';
import { CARRIERS } from './carriers.js';
import { evaluate, reviewOf, summaryOf, type Client, type Decisions } from './evaluate.js';
import { SubmissionsService } from './submissions.service.js';

/**
 * The quotes for a policy, and what the agent decides about each. A review is one policy with one
 * carrier. Until the first decision there is nothing to store, so opening a quote changes nothing.
 */
@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    @InjectModel('Review') private readonly reviews: Model<StoredReview>,
    @Inject(CARRIERS) private readonly carriers: readonly Carrier[],
    private readonly submissions: SubmissionsService,
  ) {}

  async quotes(workspace: Workspace, policyId: string): Promise<QuotesView> {
    const { ref, client } = await this.submissions.load(workspace, policyId);
    const stored = await this.reviews
      .find({ workspaceId: workspace._id, policyId })
      .lean<StoredReview[]>();
    const quotes = this.carriers.map((carrier) => {
      const decisions = stored.find(({ carrierId }) => carrierId === carrier.id);
      const evaluated = this.tryEvaluate(carrier, client, decisions ?? {});
      return {
        carrier: { id: carrier.id, name: carrier.name },
        result: evaluated.status === 'quoted' ? summaryOf(evaluated) : evaluated,
      };
    });
    // By name, so that the place in the list says nothing about a quote.
    quotes.sort((a, b) => a.carrier.name.localeCompare(b.carrier.name));
    return { ...ref, quotes };
  }

  async get(workspace: Workspace, policyId: string, carrierId: string): Promise<ReviewView> {
    const { ref, carrier, result } = await this.load(workspace, policyId, carrierId);
    return { ...ref, carrier: { id: carrier.id, name: carrier.name }, result };
  }

  async addEndorsement(
    workspace: Workspace,
    policyId: string,
    carrierId: string,
    endorsementId: string,
  ): Promise<ReviewView> {
    const { carrier, result } = await this.load(workspace, policyId, carrierId);
    const added = endorsementOf(carrier, endorsementId);
    if (result.status !== 'quoted') throw noQuote(carrier);
    // One operation adds it and removes those it replaces, so two that clash are never stored.
    const replaced = carrier.endorsements.filter(
      (other) => other !== added && overlaps(other, added),
    );
    const removed = [
      ...replaced.map(({ id }) => `endorsements.${id}`),
      // Restoring a cover takes the place of asking the client to do without it.
      ...Object.keys(added.sets).map((itemId) => `accepted.${itemId}`),
    ];
    return this.change(workspace, policyId, carrierId, {
      $set: { [`endorsements.${added.id}`]: true },
      $unset: Object.fromEntries(removed.map((field) => [field, ''])),
    });
  }

  async removeEndorsement(
    workspace: Workspace,
    policyId: string,
    carrierId: string,
    endorsementId: string,
  ): Promise<ReviewView> {
    const { carrier } = await this.load(workspace, policyId, carrierId);
    const { id } = endorsementOf(carrier, endorsementId);
    return this.change(workspace, policyId, carrierId, { $unset: { [`endorsements.${id}`]: '' } });
  }

  async accept(
    workspace: Workspace,
    policyId: string,
    carrierId: string,
    itemId: ItemId,
    acceptance: Acceptance,
  ): Promise<ReviewView> {
    const { finding } = await this.item(workspace, policyId, carrierId, itemId);
    const { current, quote, result } = finding;
    if (!isDeepStrictEqual([current, quote], [acceptance.current, acceptance.quote])) {
      throw new ApiException(
        409,
        'VALUES_CHANGED',
        'The values have changed since this page was loaded, so nothing was accepted. Look at them again.',
      );
    }
    if (result !== 'lost' && result !== 'reduced') {
      throw new ApiException(
        409,
        'NOTHING_TO_ACCEPT',
        result === 'unclear'
          ? 'This value is not known yet, so nobody can accept it. Supply the value first.'
          : 'Nothing is lost here, so there is nothing to accept.',
      );
    }
    return this.change(workspace, policyId, carrierId, {
      $set: { [`accepted.${itemId}`]: acceptance },
    });
  }

  async withdraw(
    workspace: Workspace,
    policyId: string,
    carrierId: string,
    itemId: ItemId,
  ): Promise<ReviewView> {
    await this.load(workspace, policyId, carrierId);
    return this.change(workspace, policyId, carrierId, { $unset: { [`accepted.${itemId}`]: '' } });
  }

  async supply(
    workspace: Workspace,
    policyId: string,
    carrierId: string,
    itemId: ItemId,
    value: Value,
  ): Promise<ReviewView> {
    if (value.status === 'unknown') {
      throw new ApiException(400, 'NO_VALUE', 'Enter the value that the carrier gave.');
    }
    const { canSupply } = await this.item(workspace, policyId, carrierId, itemId);
    if (!canSupply) {
      throw new ApiException(
        409,
        'ALREADY_STATED',
        'The carrier states this value itself, so it cannot be supplied.',
      );
    }
    return this.change(workspace, policyId, carrierId, {
      $set: { [`supplied.${itemId}`]: value },
    });
  }

  async removeSupplied(
    workspace: Workspace,
    policyId: string,
    carrierId: string,
    itemId: ItemId,
  ): Promise<ReviewView> {
    await this.load(workspace, policyId, carrierId);
    return this.change(workspace, policyId, carrierId, { $unset: { [`supplied.${itemId}`]: '' } });
  }

  private async load(workspace: Workspace, policyId: string, carrierId: string) {
    const { ref, client } = await this.submissions.load(workspace, policyId);
    const carrier = this.carriers.find(({ id }) => id === carrierId);
    if (!carrier) throw new NotFoundException('There is no such carrier');
    const stored = await this.reviews
      .findOne({ workspaceId: workspace._id, policyId, carrierId })
      .lean<StoredReview>();
    const evaluated = this.tryEvaluate(carrier, client, stored ?? {});
    const result = evaluated.status === 'quoted' ? reviewOf(carrier, client, evaluated) : evaluated;
    return { ref, carrier, result };
  }

  private async item(
    workspace: Workspace,
    policyId: string,
    carrierId: string,
    itemId: ItemId,
  ): Promise<ReviewItem> {
    const { carrier, result } = await this.load(workspace, policyId, carrierId);
    const item =
      result.status === 'quoted' && result.items.find(({ finding }) => finding.itemId === itemId);
    if (!item) throw noQuote(carrier);
    return item;
  }

  /** Each change sets or removes its own fields only, so changes that arrive together are all kept. */
  private async change(
    workspace: Workspace,
    policyId: string,
    carrierId: string,
    { $set, $unset }: UpdateQuery<StoredReview>,
  ): Promise<ReviewView> {
    await upsert(
      this.reviews,
      { workspaceId: workspace._id, policyId, carrierId },
      { $set: { ...$set, expiresAt: workspace.expiresAt }, $unset: $unset ?? {} },
    );
    return this.get(workspace, policyId, carrierId);
  }

  /** A fault in one carrier must not hide the quotes of the others. */
  private tryEvaluate(carrier: Carrier, client: Client, decisions: Decisions) {
    try {
      return evaluate(carrier, client, decisions);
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

const noQuote = ({ name }: Carrier) =>
  new ApiException(409, 'NO_QUOTE', `${name} gives no quote with the answers as they are now.`);
