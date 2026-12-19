import { isDeepStrictEqual } from 'node:util';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  policySchema,
  type ConfirmRequest,
  type PolicyItems,
  type PolicyView,
} from '@parity/contracts';
import { itemIds, type Policy } from '@parity/coverage';
import { assertPdfFile, PdfError, type PdfProblem } from '@parity/reading';
import { samples, sha256, type Sample } from '@parity/samples';
import { mongo, type Model } from 'mongoose';
import type { StoredPolicy, Workspace } from '../database/models.js';
import { ENV, type Env } from '../env.js';
import { ApiException } from '../http/api.exception.js';
import { Limits } from '../session/limits.js';
import { PageText } from './page-text.js';
import { PolicyReading } from './policy-reading.js';

/** Enough for a demo, and it keeps the free database from filling up. Samples come on top. */
const UPLOADS_PER_WORKSPACE = 10;
/** Counts failures too, so that nobody can keep the server busy with files that cannot be read. */
const READINGS_PER_WORKSPACE = 40;
/**
 * How long one request has a policy to itself. A reading takes two attempts of 30 seconds at most. If
 * the server stops in the middle, this is also how long the agent waits before trying again.
 */
const READING_MS = 75_000;

const pdfMessages: Record<PdfProblem, string> = {
  not_pdf: 'This file is not a PDF.',
  too_large: 'This PDF is larger than 2 MB.',
  too_many_pages: 'This PDF has more than 15 pages.',
  too_much_text: 'This PDF has too much text to read.',
  too_slow: 'This PDF took too long to open. Try saving it again as a new PDF.',
  no_text:
    'This PDF has no text, so it is probably a scan. Scans are not supported. Use the PDF the insurer sent.',
  encrypted: 'This PDF is protected with a password. Save a copy without one and try again.',
  corrupt: 'This PDF is damaged and cannot be opened.',
};

@Injectable()
export class PoliciesService {
  constructor(
    @InjectModel('Policy') private readonly policies: Model<StoredPolicy>,
    @Inject(ENV) private readonly env: Env,
    private readonly limits: Limits,
    private readonly pageText: PageText,
    private readonly reading: PolicyReading,
  ) {}

  /** Opens a policy. `read` gets its values, unless they are stored already. */
  async addSample(workspace: Workspace, sampleId: string): Promise<PolicyView> {
    const sample = samples.find(({ id }) => id === sampleId);
    if (!sample) throw new NotFoundException('There is no such sample');
    return this.add(workspace, sample.pdf);
  }

  async add(workspace: Workspace, pdf: Uint8Array): Promise<PolicyView> {
    const hash = sha256(pdf);
    const sample = samples.find((candidate) => candidate.sha256 === hash);
    try {
      assertPdfFile(pdf);
      const known = await this.findByHash(workspace, hash);
      if (known) return viewOf(known);
      // Before the file is opened: the public demo never parses a PDF it does not know.
      if (!sample && !this.env.ALLOW_ANY_PDF) {
        throw new ApiException(
          422,
          'SAMPLES_ONLY',
          'This demo reads only its own sample policies. Reading sends the text to outside AI services, and a public demo should not receive a real policy.',
        );
      }
      return await (sample
        ? this.openSample(workspace, sample)
        : this.openUpload(workspace, pdf, hash));
    } catch (error) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        // Another request of this visitor stored the same PDF first.
        const known = await this.findByHash(workspace, hash);
        if (known) return viewOf(known);
      }
      if (!(error instanceof PdfError)) throw error;
      const { problem } = error;
      throw new ApiException(
        problem === 'too_large' ? 413 : 422,
        `PDF_${problem.toUpperCase()}`,
        pdfMessages[problem],
      );
    }
  }

  private async openSample(workspace: Workspace, sample: Sample): Promise<PolicyView> {
    await this.takeReading(workspace);
    const pages = await this.pageText.ofSample(sample);
    const reading = await this.reading.withoutLive(workspace._id.toString(), pages, sample);
    return this.store(workspace, sample.sha256, { title: sample.insured, pages, ...reading });
  }

  private async openUpload(
    workspace: Workspace,
    pdf: Uint8Array,
    hash: string,
  ): Promise<PolicyView> {
    const uploads = `uploads:${workspace._id.toString()}`;
    const full = new ApiException(
      429,
      'TOO_MANY_POLICIES',
      `One demo can hold ${UPLOADS_PER_WORKSPACE} of your own files, and this one is full.`,
    );
    if (await this.limits.isUsedUp(uploads, UPLOADS_PER_WORKSPACE)) throw full;
    const pages = await this.pageText.ofUpload(pdf, () => this.takeReading(workspace));
    // Says now that nothing can read this file, and not after it was stored.
    await this.reading.withoutLive(workspace._id.toString(), pages);
    // Only now, so that a file which cannot be opened takes no place.
    if (!(await this.limits.take(uploads, UPLOADS_PER_WORKSPACE))) throw full;
    try {
      return await this.store(workspace, hash, { title: 'Uploaded policy', pages });
    } catch (error) {
      await this.limits.giveBack(uploads);
      throw error;
    }
  }

  private async takeReading(workspace: Workspace): Promise<void> {
    const readings = `readings:${workspace._id.toString()}`;
    if (await this.limits.take(readings, READINGS_PER_WORKSPACE)) return;
    throw new ApiException(
      429,
      'TOO_MANY_READINGS',
      'This demo has read as many files as it may. You can still use the policies you have.',
    );
  }

  private async store(
    workspace: Workspace,
    hash: string,
    policy: Pick<StoredPolicy, 'title' | 'pages' | 'origin' | 'extracted'>,
  ): Promise<PolicyView> {
    const stored = await this.policies.create({
      ...policy,
      workspaceId: workspace._id,
      sha256: hash,
      confirmed: {},
      expiresAt: workspace.expiresAt,
    });
    return viewOf(stored.toObject());
  }

  private findByHash(workspace: Workspace, hash: string) {
    return this.policies.findOne({ workspaceId: workspace._id, sha256: hash }).lean<StoredPolicy>();
  }

  async get(workspace: Workspace, id: string): Promise<PolicyView> {
    return viewOf(await this.find(workspace, id));
  }

  /**
   * Reads a policy that has no values yet. Of requests that arrive together only one does it, and the
   * others are told that it is being read. All the work is done before the reply, because a serverless
   * function may stop right after it.
   */
  async read(workspace: Workspace, id: string): Promise<PolicyView> {
    await this.find(workspace, id);
    const readingUntil = new Date(Date.now() + READING_MS);
    const policy = await this.policies
      .findOneAndUpdate(
        {
          ...ownedBy(workspace, id),
          extracted: { $exists: false },
          readingUntil: { $not: { $gt: new Date() } }, // missing, or over
        },
        { $set: { readingUntil } },
      )
      .lean<StoredPolicy>();
    if (policy) {
      // A reading that took too long may not touch the one that came after it.
      const mine = { ...ownedBy(workspace, id), readingUntil };
      const sample = samples.find(({ sha256 }) => sha256 === policy.sha256);
      try {
        const reading = await this.reading.read(workspace._id.toString(), policy.pages, sample);
        await this.policies.updateOne(mine, { $set: reading });
      } catch (error) {
        await this.policies.updateOne(mine, { $set: { readingUntil: new Date() } });
        throw error;
      }
    }
    return this.get(workspace, id);
  }

  async confirm(workspace: Workspace, id: string, request: ConfirmRequest): Promise<PolicyView> {
    const { itemId, read, value } = request;
    const { extracted } = await this.find(workspace, id);
    if (!extracted) throw notRead();
    const stored = extracted[itemId].value;
    if (!isDeepStrictEqual(read, stored)) {
      throw new ApiException(
        409,
        'OTHER_VALUE',
        'This page shows another value than the one that was read. Load the page again.',
      );
    }
    const how = isDeepStrictEqual(value, stored) ? 'accepted' : 'corrected';
    const confirmation = { value, how, at: new Date().toISOString() };
    const policy = await this.policies
      .findOneAndUpdate(
        ownedBy(workspace, id),
        { $set: { [`confirmed.${itemId}`]: confirmation } },
        { returnDocument: 'after' },
      )
      .lean<StoredPolicy>();
    if (!policy) throw new NotFoundException('There is no such policy');
    return viewOf(policy);
  }

  /** The policy to compare with quotes: one with every value confirmed. */
  async findConfirmed(
    workspace: Workspace,
    id: string,
  ): Promise<{ policy: StoredPolicy; current: Policy }> {
    const policy = await this.find(workspace, id);
    const current = confirmedPolicy(policy);
    if (current) return { policy, current };
    if (!policy.extracted) throw notRead();
    throw new ApiException(
      409,
      'POLICY_NOT_CONFIRMED',
      'Confirm every value of the current policy first. Only confirmed values are compared.',
    );
  }

  private async find(workspace: Workspace, id: string): Promise<StoredPolicy> {
    const policy = /^[0-9a-f]{24}$/.test(id)
      ? await this.policies.findOne(ownedBy(workspace, id)).lean<StoredPolicy>()
      : null;
    // The same answer for a policy of someone else, so that nobody can find out which ids exist.
    if (!policy) throw new NotFoundException('There is no such policy');
    return policy;
  }
}

const notRead = () =>
  new ApiException(
    409,
    'POLICY_NOT_READ',
    'This policy has not been read yet. Open it, wait for its values and confirm them first.',
  );

const ownedBy = (workspace: Workspace, id: string) => ({ _id: id, workspaceId: workspace._id });

/** The policy as the agent confirmed it. Null while any item is still open. */
export function confirmedPolicy({ confirmed }: Pick<StoredPolicy, 'confirmed'>): Policy | null {
  const values = Object.entries(confirmed).map(([itemId, { value }]) => [itemId, value]);
  const complete = policySchema.safeParse(Object.fromEntries(values));
  return complete.success ? complete.data : null;
}

function viewOf(policy: StoredPolicy): PolicyView {
  const { _id, title, expiresAt, origin, pages, extracted, confirmed, readingUntil } = policy;
  const opened = { id: _id.toString(), title, expiresAt: expiresAt.toISOString(), pages };
  if (!origin || !extracted) {
    if (!readingUntil) return { ...opened, state: 'unread' };
    return { ...opened, state: readingUntil > new Date() ? 'reading' : 'failed' };
  }
  const items = Object.fromEntries(
    itemIds.map((itemId) => [
      itemId,
      { ...extracted[itemId], confirmed: confirmed[itemId] ?? null },
    ]),
  ) as PolicyItems;
  return {
    ...opened,
    state: 'read',
    origin,
    items,
    confirmedPolicy: confirmedPolicy(policy),
  };
}
