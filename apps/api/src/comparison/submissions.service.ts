import { Inject, Injectable } from '@nestjs/common';
import { chapters, isAnswerTo, juniperStreetBakery, questionsOf } from '@parity/carriers';
import type { Carrier, Form } from '@parity/carriers';
import { answersSchema } from '@parity/contracts';
import type { SaveSubmission, SubmissionView } from '@parity/contracts';
import type { Policy } from '@parity/coverage';
import { bakerySample } from '@parity/samples';

import { Cases } from '../cases/cases.js';
import type { StoredPolicy, Workspace } from '../database/models.js';
import { InvalidRequestException } from '../http/zod.pipe.js';
import { CARRIERS } from './carriers.js';

const example = {
  answers: answersSchema.parse(juniperStreetBakery.answers),
  currentPremiumCents: juniperStreetBakery.currentPremiumCents,
};

/** The agent's answers about a client: one set for each policy, and one form for all carriers. */
@Injectable()
export class SubmissionsService {
  constructor(
    @Inject(CARRIERS) private readonly carriers: readonly Carrier[],
    private readonly cases: Cases,
  ) {}

  async get(workspace: Workspace, policyId: string): Promise<SubmissionView> {
    return this.viewOf(await this.cases.find(workspace, policyId));
  }

  async save(
    workspace: Workspace,
    policyId: string,
    revision: number,
    { answers: changes = {}, currentPremiumCents }: SaveSubmission,
  ): Promise<SubmissionView> {
    const policy = await this.cases.change(workspace, policyId, revision, (now) => {
      this.cases.clientOf(now); // throws when there is nothing to compare yet
      this.checkAnswers(changes);
      const saved = new Set(Object.keys(changes));
      if (currentPremiumCents !== undefined) saved.add('currentPremiumCents');
      const answers = Object.entries({ ...now.answers, ...changes }).filter(
        (entry): entry is [string, NonNullable<(typeof entry)[1]>] => entry[1] !== null,
      );
      return {
        answers: Object.fromEntries(answers),
        ...(currentPremiumCents !== undefined && { currentPremiumCents }),
        ...(now.preparedAnswers && {
          preparedAnswers: now.preparedAnswers.filter((id) => !saved.has(id)),
        }),
      };
    });
    return this.viewOf(policy);
  }

  /**
   * The example answers of the bakery, for what the agent has not answered. Null when that is
   * nothing.
   */
  prepare(policy: StoredPolicy) {
    const missing = Object.entries(example.answers).filter(([id]) => !(id in policy.answers));
    const filled = missing.map(([id]) => id);
    if (policy.currentPremiumCents === null) filled.push('currentPremiumCents');
    if (filled.length === 0) return null;
    this.checkAnswers(Object.fromEntries(missing));
    return {
      answers: { ...Object.fromEntries(missing), ...policy.answers },
      currentPremiumCents: policy.currentPremiumCents ?? example.currentPremiumCents,
      preparedAnswers: [...(policy.preparedAnswers ?? []), ...filled],
    };
  }

  private viewOf(policy: StoredPolicy): SubmissionView {
    const { form, current } = this.cases.clientOf(policy);
    return {
      ...this.cases.refOf(policy),
      carriers: this.carriers.map(({ id, name }) => ({ id, name })),
      chapters: chapters.filter(({ id }) =>
        form.questions.some(({ question }) => question.chapter === id),
      ),
      questions: questionsIn(form, current),
      answers: policy.answers,
      printedPremiumCents: printedPremium(policy.pages),
      example: policy.sha256 === bakerySample.sha256 ? example : null,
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

/** Null when the text gives no yearly price, or more than one, because nobody can then say which. */
export function printedPremium(pages: readonly string[]): number | null {
  const found = pages
    .join('\n')
    .matchAll(/\b(?:annual premium|total premium)[^$\n]{0,30}\$(\d[\d,]{0,11})(\.\d\d)?(?!\d)/gi);
  const amounts = new Set(
    Array.from(found, ([, dollars = '', cents = '']) =>
      Math.round(Number(dollars.replaceAll(',', '') + cents) * 100),
    ),
  );
  const [only] = amounts;
  return amounts.size === 1 && only ? only : null;
}

function questionsIn({ questions }: Form, current: Policy): SubmissionView['questions'] {
  return questions.map(({ question, neededBy, followUp }) => {
    const { id, text, chapter, hintFrom } = question;
    const hint =
      hintFrom && current[hintFrom.item].status !== 'unknown'
        ? {
            itemId: hintFrom.item,
            value: current[hintFrom.item],
            isSameAmount: hintFrom.isSameAmount,
          }
        : null;
    const base = { id, text, chapter, neededBy, followUp, hint };
    return question.type === 'choice'
      ? { ...base, type: question.type, options: [...question.options] }
      : { ...base, type: question.type };
  });
}
