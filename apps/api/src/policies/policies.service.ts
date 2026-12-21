import { isDeepStrictEqual } from 'node:util';

import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ConfirmRequest, PolicyItems, PolicyView } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import { assertPdfFile, findingsOf, PdfError } from '@parity/reading';
import type { PdfProblem } from '@parity/reading';
import { bakerySample, samples, sha256 } from '@parity/samples';
import type { Sample } from '@parity/samples';
import type { Model } from 'mongoose';

import { Cases, confirmedPolicy, notRead, ownedBy, sentOf } from '../cases/cases.js';
import { SubmissionsService } from '../comparison/submissions.service.js';
import { isDuplicateKey } from '../database/duplicate-key.js';
import type { StoredPolicy, Workspace } from '../database/models.js';
import { ENV } from '../env.js';
import type { Env } from '../env.js';
import { ApiException } from '../http/api.exception.js';
import { Limits } from '../session/limits.js';
import { PageText } from './page-text.js';
import { PolicyReading } from './policy-reading.js';
import type { Reading } from './policy-reading.js';

/** Enough for a demo, and it keeps the free database from filling up. Samples come on top. */
const UPLOADS_PER_WORKSPACE = 10;
/** Counts failures too, so that nobody can keep the server busy with files that cannot be read. */
const READINGS_PER_WORKSPACE = 40;
/**
 * How long one request has a policy to itself. A reading takes two attempts of 30 seconds at most.
 * If the server stops in the middle, this is also how long the agent waits before trying again.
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
    private readonly cases: Cases,
    private readonly limits: Limits,
    private readonly pageText: PageText,
    private readonly reading: PolicyReading,
    private readonly submissions: SubmissionsService,
  ) {}

  /** Opens a policy. `read` gets its values, unless they are stored already. */
  async addSample(workspace: Workspace, sampleId: string): Promise<PolicyView> {
    const sample = samples.find(({ id }) => id === sampleId);
    if (!sample) throw new NotFoundException('There is no such sample');
    return this.add(workspace, sample.pdf);
  }

  /**
   * Opens the bakery with its values confirmed and the example answers filled in, for a visitor who
   * skips both steps. Only this sample can be opened so. What the agent confirmed, corrected or
   * answered before stays, and while an offer is out nothing changes. The values are the stored
   * reading's, which a test compares with the answer key.
   */
  async addPrepared(workspace: Workspace): Promise<PolicyView> {
    const { id } = await this.add(workspace, bakerySample.pdf, true);
    let policy = await this.cases.find(workspace, id);
    const reading = this.reading.prepared(policy.pages, bakerySample);
    if (!policy.extracted) {
      // Opened before, and still without values. A live reading that ends later changes nothing.
      await this.policies.updateOne(
        { ...ownedBy(workspace, id), extracted: { $exists: false } },
        { $set: reading },
      );
      policy = await this.cases.find(workspace, id);
    }
    const isDone = (now: StoredPolicy) =>
      now.offer || (confirmedPolicy(now) && !this.submissions.prepare(now));
    if (isDone(policy)) return viewOf(policy, this.cases);
    try {
      const changed = await this.cases.change(workspace, id, policy.revision, (now) => {
        if (!now.extracted) throw notRead();
        const at = new Date().toISOString();
        const prepared = itemIds.map(
          (itemId) =>
            [itemId, { value: reading.extracted[itemId].value, how: 'prepared', at }] as const,
        );
        return {
          confirmed: { ...Object.fromEntries(prepared), ...now.confirmed },
          ...this.submissions.prepare(now),
        };
      });
      return viewOf(changed, this.cases);
    } catch (error) {
      // Another request of this visitor did the same at the same moment.
      const now = await this.cases.find(workspace, id);
      if (isDone(now)) return viewOf(now, this.cases);
      throw error;
    }
  }

  async add(workspace: Workspace, pdf: Uint8Array, prepared = false): Promise<PolicyView> {
    const hash = sha256(pdf);
    const sample = samples.find((candidate) => candidate.sha256 === hash);
    try {
      assertPdfFile(pdf);
      const known = await this.findByHash(workspace, hash);
      if (known) return viewOf(known, this.cases);
      // Before the file is opened: the public demo never parses a PDF it does not know.
      if (!sample && !this.env.ALLOW_ANY_PDF) {
        throw new ApiException(
          422,
          'SAMPLES_ONLY',
          'This demo reads only its own sample policies. Reading sends the text to outside AI services, and a public demo should not receive a real policy.',
        );
      }
      return await (sample
        ? this.openSample(workspace, sample, prepared)
        : this.openUpload(workspace, pdf, hash));
    } catch (error) {
      if (isDuplicateKey(error)) {
        // Another request of this visitor stored the same PDF first.
        const known = await this.findByHash(workspace, hash);
        if (known) return viewOf(known, this.cases);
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

  private async openSample(
    workspace: Workspace,
    sample: Sample,
    prepared: boolean,
  ): Promise<PolicyView> {
    await this.takeReading(workspace);
    const pages = await this.pageText.ofSample(sample);
    const reading: Reading | null = prepared
      ? this.reading.prepared(pages, sample)
      : await this.reading.withoutLive(workspace._id.toString(), pages, sample);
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
      answers: {},
      currentPremiumCents: null,
      reviews: {},
      revision: 0,
      expiresAt: workspace.expiresAt,
    });
    return viewOf(stored.toObject(), this.cases);
  }

  private findByHash(workspace: Workspace, hash: string) {
    return this.policies.findOne({ workspaceId: workspace._id, sha256: hash }).lean<StoredPolicy>();
  }

  async get(workspace: Workspace, id: string): Promise<PolicyView> {
    return viewOf(await this.cases.find(workspace, id), this.cases);
  }

  /**
   * Reads a policy that has no values yet. Of requests that arrive together only one does it, and
   * the others are told that it is being read. All the work is done before the reply, because a
   * serverless function may stop right after it.
   */
  async read(workspace: Workspace, id: string): Promise<PolicyView> {
    await this.cases.find(workspace, id);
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
      const mine = { ...ownedBy(workspace, id), readingUntil, extracted: { $exists: false } };
      const sample = samples.find((candidate) => candidate.sha256 === policy.sha256);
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

  async confirm(
    workspace: Workspace,
    id: string,
    revision: number,
    { itemId, read, value }: ConfirmRequest,
  ): Promise<PolicyView> {
    const policy = await this.cases.change(workspace, id, revision, ({ extracted, confirmed }) => {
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
      return {
        confirmed: { ...confirmed, [itemId]: { value, how, at: new Date().toISOString() } },
      };
    });
    return viewOf(policy, this.cases);
  }
}

function viewOf(policy: StoredPolicy, cases: Cases): PolicyView {
  const { _id, title, expiresAt, origin, pages, extracted, confirmed, readingUntil } = policy;
  const { revision } = policy;
  const opened = {
    id: _id.toString(),
    revision,
    title,
    expiresAt: expiresAt.toISOString(),
    sent: sentOf(policy),
    pages,
  };
  if (!origin || !extracted) {
    if (!readingUntil) return { ...opened, state: 'unread' };
    return { ...opened, state: readingUntil > new Date() ? 'reading' : 'failed' };
  }
  // SAFETY: Every item id is there once, with what was read and confirmed for that same item.
  const items = Object.fromEntries(
    itemIds.map((itemId) => [
      itemId,
      {
        ...extracted[itemId],
        confirmed: confirmed[itemId] ?? null,
        findings: findingsOf(itemId, extracted[itemId], pages),
      },
    ]),
  ) as PolicyItems;
  return {
    ...opened,
    state: 'read',
    origin,
    items,
    confirmedPolicy: confirmedPolicy(policy),
    needsAnswers: cases.needsAnswers(policy),
  };
}
