import {
  isAnswerTo,
  juniperStreetBakery,
  merge,
  questionsOf,
  type Carrier,
  type Form,
} from '@parity/carriers';
import type { SaveSubmission, SubmissionView } from '@parity/contracts';
import type { Policy } from '@parity/coverage';
import { samples } from '@parity/samples';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { StoredPolicy, StoredSubmission, Workspace } from '../database/models.js';
import { InvalidRequestException } from '../http/zod.pipe.js';
import { PoliciesService } from '../policies/policies.service.js';
import { CARRIERS } from './carriers.js';
import type { Client } from './evaluate.js';

const bakery = samples.find(({ id }) => id === 'juniper-street-bakery');

export interface LoadedSubmission {
  policy: StoredPolicy;
  /** The start of every reply. */
  ref: Pick<SubmissionView, 'policyId' | 'title' | 'expiresAt' | 'currentPremiumCents'>;
  client: Client;
  answers: SubmissionView['answers'];
}

/** The agent's answers about a client: one set for each policy, and one form for all carriers. */
@Injectable()
export class SubmissionsService {
  constructor(
    @InjectModel('Submission') private readonly submissions: Model<StoredSubmission>,
    @Inject(CARRIERS) private readonly carriers: readonly Carrier[],
    private readonly policies: PoliciesService,
  ) {}

  async get(workspace: Workspace, policyId: string): Promise<SubmissionView> {
    const { policy, ref, client, answers } = await this.load(workspace, policyId);
    return {
      ...ref,
      carriers: this.carriers.map(({ id, name }) => ({ id, name })),
      questions: questionsIn(client.form, client.current),
      answers,
      example:
        policy.sha256 === bakery?.sha256
          ? {
              answers: juniperStreetBakery.answers as SubmissionView['answers'],
              currentPremiumCents: juniperStreetBakery.currentPremiumCents,
            }
          : null,
    };
  }

  async save(
    workspace: Workspace,
    policyId: string,
    { answers = {}, currentPremiumCents }: SaveSubmission,
  ): Promise<SubmissionView> {
    await this.policies.findConfirmed(workspace, policyId);
    this.checkAnswers(answers);
    // Each value is set by itself, so two changes that arrive together are both kept.
    const changes: [string, unknown][] = Object.entries(answers).map(([id, answer]) => [
      `answers.${id}`,
      answer,
    ]);
    if (currentPremiumCents !== undefined) {
      changes.push(['currentPremiumCents', currentPremiumCents]);
    }
    await this.submissions.updateOne(
      { workspaceId: workspace._id, policyId },
      {
        $set: {
          ...Object.fromEntries(changes.filter(([, value]) => value !== null)),
          expiresAt: workspace.expiresAt,
        },
        $unset: Object.fromEntries(changes.filter(([, value]) => value === null)),
      },
      // When two first changes arrive together, the unique index lets one make the document, and
      // MongoDB then tries the other again by itself.
      { upsert: true },
    );
    return this.get(workspace, policyId);
  }

  async load(workspace: Workspace, policyId: string): Promise<LoadedSubmission> {
    const { policy, current } = await this.policies.findConfirmed(workspace, policyId);
    const stored = await this.submissions
      .findOne({ workspaceId: workspace._id, policyId })
      .lean<StoredSubmission>();
    const answers = stored?.answers ?? {};
    const currentPremiumCents = stored?.currentPremiumCents ?? null;
    return {
      policy,
      ref: {
        policyId,
        title: policy.title,
        expiresAt: policy.expiresAt.toISOString(),
        currentPremiumCents,
      },
      client: { current, form: merge(this.carriers, answers), currentPremiumCents },
      answers,
    };
  }

  /** `merge` would ignore an answer that does not fit. Saying so here keeps it out of the database. */
  private checkAnswers(answers: NonNullable<SaveSubmission['answers']>) {
    const questions = new Map(this.carriers.flatMap(questionsOf).map(({ ask }) => [ask.id, ask]));
    const issues = Object.entries(answers).flatMap(([id, answer]) => {
      const question = questions.get(id);
      const path = `answers.${id}`;
      if (!question) return [{ path, message: 'No carrier asks this' }];
      if (answer === null || isAnswerTo(question, answer)) return [];
      return [{ path, message: `This is not an answer to "${question.text}"` }];
    });
    if (issues.length > 0) throw new InvalidRequestException(issues);
  }
}

function questionsIn({ questions }: Form, current: Policy): SubmissionView['questions'] {
  return questions.map(({ question, neededBy }) => {
    const { id, text, hintFrom } = question;
    const known = hintFrom && current[hintFrom].status !== 'unknown';
    const hint = known ? { itemId: hintFrom, value: current[hintFrom] } : null;
    const base = { id, text, neededBy, hint };
    return question.type === 'choice'
      ? { ...base, type: question.type, options: [...question.options] }
      : { ...base, type: question.type };
  });
}
