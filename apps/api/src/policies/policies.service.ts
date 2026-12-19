import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  canConfirmTogether,
  policySchema,
  type ConfirmRequest,
  type PolicyItems,
  type PolicyView,
} from '@parity/contracts';
import { itemIds, type Policy } from '@parity/coverage';
import { assertPdfFile, PdfError, readPdfPages, type PdfProblem } from '@parity/reading';
import { samples, sha256 } from '@parity/samples';
import type { Model } from 'mongoose';
import type { StoredPolicy, Workspace } from '../database/models.js';
import { ENV, type Env } from '../env.js';
import { ApiException } from '../http/api.exception.js';
import { Limits } from '../session/limits.js';
import { PolicyReading } from './policy-reading.js';

/** Enough for a demo, and it keeps the free database from filling up. */
const POLICIES_PER_WORKSPACE = 10;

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
    private readonly reading: PolicyReading,
  ) {}

  async addSample(workspace: Workspace, sampleId: string): Promise<PolicyView> {
    const sample = samples.find(({ id }) => id === sampleId);
    if (!sample) throw new NotFoundException('There is no such sample');
    return this.add(workspace, sample.pdf);
  }

  async add(workspace: Workspace, pdf: Uint8Array): Promise<PolicyView> {
    const workspaceId = workspace._id.toString();
    const hash = sha256(pdf);
    const sample = samples.find((candidate) => candidate.sha256 === hash);
    try {
      assertPdfFile(pdf);
      // Before the file is opened: the public demo never parses a PDF it does not know.
      if (!sample && !this.env.ALLOW_ANY_PDF) {
        throw new ApiException(
          422,
          'SAMPLES_ONLY',
          'This demo reads only its own sample policies. Google may use what is sent to its free AI service, so a real policy must not end up there.',
        );
      }
      if (!(await this.limits.take(`policies:${workspaceId}`, POLICIES_PER_WORKSPACE))) {
        throw new ApiException(
          429,
          'TOO_MANY_POLICIES',
          `One demo can hold ${POLICIES_PER_WORKSPACE} policies, and this one is full.`,
        );
      }
      const pages = await readPdfPages(pdf);
      const { origin, extracted } = await this.reading.read(workspaceId, pages, sample);
      const policy = await this.policies.create({
        workspaceId: workspace._id,
        title: sample?.insured ?? 'Uploaded policy',
        sha256: hash,
        pages,
        origin,
        extracted,
        confirmed: {},
        expiresAt: workspace.expiresAt,
      });
      return viewOf(policy.toObject());
    } catch (error) {
      if (!(error instanceof PdfError)) throw error;
      const { problem } = error;
      throw new ApiException(
        problem === 'too_large' ? 413 : 422,
        `PDF_${problem.toUpperCase()}`,
        pdfMessages[problem],
      );
    }
  }

  async get(workspace: Workspace, id: string): Promise<PolicyView> {
    return viewOf(await this.find(workspace, id));
  }

  async confirm(workspace: Workspace, id: string, request: ConfirmRequest): Promise<PolicyView> {
    const { extracted } = await this.find(workspace, id);
    const filter = ownedBy(workspace, id);
    const options = { returnDocument: 'after', updatePipeline: true } as const;
    let update;
    if (request.action === 'confirm_item') {
      const { itemId, value } = request.item;
      update = { $set: { [`confirmed.${itemId}`]: value } };
    } else {
      const checked = Object.fromEntries(
        itemIds
          .filter((itemId) => canConfirmTogether(extracted[itemId]))
          .map((itemId) => [itemId, extracted[itemId].value]),
      );
      // What the agent has already confirmed or corrected comes last, and so wins.
      const merged = { $mergeObjects: [{ $literal: checked }, '$confirmed'] };
      update = [{ $set: { confirmed: merged } }];
    }
    const policy = await this.policies
      .findOneAndUpdate(filter, update, options)
      .lean<StoredPolicy>();
    if (!policy) throw new NotFoundException('There is no such policy');
    return viewOf(policy);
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

const ownedBy = (workspace: Workspace, id: string) => ({ _id: id, workspaceId: workspace._id });

/** The policy as the agent confirmed it. Null while any item is still open. */
export function confirmedPolicy({ confirmed }: Pick<StoredPolicy, 'confirmed'>): Policy | null {
  const complete = policySchema.safeParse(confirmed);
  return complete.success ? complete.data : null;
}

function viewOf(policy: StoredPolicy): PolicyView {
  const { _id, title, expiresAt, origin, pages, extracted, confirmed } = policy;
  const items = Object.fromEntries(
    itemIds.map((itemId) => [
      itemId,
      { ...extracted[itemId], confirmed: confirmed[itemId] ?? null },
    ]),
  ) as PolicyItems;
  return {
    id: _id.toString(),
    title,
    expiresAt: expiresAt.toISOString(),
    origin,
    pages,
    items,
    confirmedPolicy: confirmedPolicy(policy),
  };
}
