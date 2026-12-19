import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { merge, type Carrier } from '@parity/carriers';
import { policySchema, type SubmissionView } from '@parity/contracts';
import type { Policy } from '@parity/coverage';
import type { Model } from 'mongoose';
import { CARRIERS } from '../comparison/carriers.js';
import { settle, type Client } from '../comparison/evaluate.js';
import type { StoredPolicy, Workspace } from '../database/models.js';
import { ApiException } from '../http/api.exception.js';

/** What an agent changes. All of it is in one document, so that one update can check all of it. */
type Contents = Pick<StoredPolicy, 'confirmed' | 'answers' | 'currentPremiumCents' | 'reviews'>;

/**
 * A case is one client's policy, the answers about them and the decisions about each quote. It is one
 * document with one revision, and `change` is the only way to change it. So nothing can be decided
 * about values that are no longer true, whatever arrives late, twice or from another window.
 */
@Injectable()
export class Cases {
  constructor(
    @InjectModel('Policy') private readonly policies: Model<StoredPolicy>,
    @Inject(CARRIERS) private readonly carriers: readonly Carrier[],
  ) {}

  async find(workspace: Workspace, id: string): Promise<StoredPolicy> {
    const policy = /^[0-9a-f]{24}$/.test(id)
      ? await this.policies.findOne(ownedBy(workspace, id)).lean<StoredPolicy>()
      : null;
    // The same answer for a policy of someone else, so that nobody can find out which ids exist.
    if (!policy) throw new NotFoundException('There is no such policy');
    return policy;
  }

  /**
   * Changes a case that is still at `revision`, the one that the page showed. `change` gets the case
   * as it is, returns what is new, and throws when that is not allowed.
   */
  async change(
    workspace: Workspace,
    id: string,
    revision: number,
    change: (policy: StoredPolicy) => Partial<Contents>,
  ): Promise<StoredPolicy> {
    const policy = await this.find(workspace, id);
    if (policy.revision !== revision) throw caseChanged();
    const { confirmed, answers, currentPremiumCents, reviews } = { ...policy, ...change(policy) };
    const next = { confirmed, answers, currentPremiumCents };
    const client = this.tryClientOf(next);
    const stored = await this.policies
      .findOneAndUpdate(
        // Checked again in the update itself, because another one may have come first.
        { ...ownedBy(workspace, id), revision },
        {
          $set: {
            ...next,
            reviews: client ? settle(this.carriers, client, reviews) : reviews,
            revision: revision + 1,
          },
        },
        { returnDocument: 'after' },
      )
      .lean<StoredPolicy>();
    if (!stored) throw caseChanged();
    return stored;
  }

  /** What to quote and compare with. Only a policy with every value confirmed is compared. */
  clientOf(policy: StoredPolicy): Client {
    const client = this.tryClientOf(policy);
    if (client) return client;
    if (!policy.extracted) throw notRead();
    throw new ApiException(
      409,
      'POLICY_NOT_CONFIRMED',
      'Confirm every value of the current policy first. Only confirmed values are compared.',
    );
  }

  private tryClientOf(policy: Omit<Contents, 'reviews'>): Client | null {
    const { answers, currentPremiumCents } = policy;
    const current = confirmedPolicy(policy);
    return current && { current, form: merge(this.carriers, answers), currentPremiumCents };
  }
}

const caseChanged = () =>
  new ApiException(
    409,
    'CASE_CHANGED',
    'Something about this client was changed after this page was loaded, so nothing was saved.',
  );

export const notRead = () =>
  new ApiException(
    409,
    'POLICY_NOT_READ',
    'This policy has not been read yet. Open it, wait for its values and confirm them first.',
  );

export const ownedBy = (workspace: Workspace, id: string) => ({
  _id: id,
  workspaceId: workspace._id,
});

/** The policy as the agent confirmed it. Null while any item is still open. */
export function confirmedPolicy({ confirmed }: Pick<StoredPolicy, 'confirmed'>): Policy | null {
  const values = Object.entries(confirmed).map(([itemId, { value }]) => [itemId, value]);
  const complete = policySchema.safeParse(Object.fromEntries(values));
  return complete.success ? complete.data : null;
}

/** What every reply about the answers and the quotes starts with. */
export const refOf = (
  policy: StoredPolicy,
): Pick<
  SubmissionView,
  'policyId' | 'revision' | 'title' | 'expiresAt' | 'currentPremiumCents'
> => ({
  policyId: policy._id.toString(),
  revision: policy.revision,
  title: policy.title,
  expiresAt: policy.expiresAt.toISOString(),
  currentPremiumCents: policy.currentPremiumCents,
});
