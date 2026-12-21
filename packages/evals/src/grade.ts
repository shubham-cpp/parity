import { itemIds } from '@parity/coverage';
import type { Value } from '@parity/coverage';
import { parseClaims } from '@parity/reading';
import { z } from 'zod';

import type { Case } from './cases.js';
import type { QuestionCase } from './question-cases.js';
import type { ReadingCase } from './reading-cases.js';

export interface Grade {
  /** False when the output does not fit the schema. Then every answer counts as missed. */
  valid: boolean;
  right: number;
  /** Said something untrue, or made up an answer. The worst outcome. */
  wrong: number;
  /** Said "unknown" although the document tells. The agent has to find it. */
  missed: number;
  /** Quotes given for a value, and how many of them are word for word on the stated page. */
  quotes: number;
  exactQuotes: number;
  mistakes: string[];
}

type Outcome = 'right' | 'wrong' | 'missed';

export function grade(each: Case, output: string): Grade {
  return 'pages' in each ? gradeReading(each, output) : gradeQuestions(each, output);
}

const empty = (): Grade => ({
  valid: true,
  right: 0,
  wrong: 0,
  missed: 0,
  quotes: 0,
  exactQuotes: 0,
  mistakes: [],
});

const invalid = (count: number): Grade => ({
  ...empty(),
  valid: false,
  missed: count,
  mistakes: ['The output does not fit the schema.'],
});

function gradeReading(each: ReadingCase, output: string): Grade {
  const claims = parseClaims(output);
  if (!claims) return invalid(itemIds.length);

  const result = empty();
  for (const itemId of itemIds) {
    const { value, page, quote } = claims[itemId];
    const expected = each.expected[itemId] ?? { status: 'unknown' };
    const lenient =
      each.eitherUnknownOrNotIncluded?.includes(itemId) && value && value.status !== 'stated';
    const outcome = lenient ? 'right' : outcomeOf(value, expected);
    result[outcome]++;
    if (outcome !== 'right') {
      result.mistakes.push(
        `${itemId}: ${outcome}. Policy: ${said(expected)}. Model: ${said(value)}.`,
      );
    }
    if (value?.status !== 'unknown') {
      result.quotes++;
      const text = page === null ? undefined : each.pages[page - 1];
      if (text && quote?.trim() && plain(text).includes(plain(quote))) result.exactQuotes++;
      else result.mistakes.push(`${itemId}: the quote is not on page ${page ?? '(none)'}.`);
    }
  }
  return result;
}

/** Null is a value that does not fit the item, such as "about a year". Nobody can use it. */
function outcomeOf(value: Value | null, expected: Value): Outcome {
  if (said(value) === said(expected)) return 'right';
  return value?.status === 'unknown' ? 'missed' : 'wrong';
}

function said(value: Value | null): string {
  if (!value) return 'not usable';
  return value.status === 'stated' ? String(value.value) : value.status;
}

const answersSchema = z.object({
  answers: z.array(z.object({ number: z.number(), answer: z.string().nullable() })),
});

function gradeQuestions({ questions }: QuestionCase, output: string): Grade {
  const parsed = answersIn(output);
  if (!parsed) return invalid(questions.length);

  const result = empty();
  for (const [index, [question, expected]] of questions.entries()) {
    const answer = parsed.answers.find(({ number }) => number === index + 1)?.answer ?? null;
    const outcome = answerOutcome(answer, expected);
    result[outcome]++;
    if (outcome !== 'right') {
      result.mistakes.push(
        `"${question}" ${outcome}. Right: ${expected ?? 'not in the document'}. Model: ${answer ?? 'null'}.`,
      );
    }
  }
  return result;
}

function answerOutcome(answer: string | null, expected: string | number | null): Outcome {
  if (isAnswer(answer, expected)) return 'right';
  return answer === null ? 'missed' : 'wrong';
}

function isAnswer(answer: string | null, expected: string | number | null): boolean {
  if (answer === null || expected === null) return answer === expected;
  const text = answer.trim().replace(/\.$/, '');
  if (typeof expected === 'number') {
    return /\d/.test(text) && Number(text.replaceAll(/[$,]/g, '')) === expected;
  }
  // Only a copied passage has to keep its capitals.
  return expected.length > 1 && /[^a-z]/.test(expected)
    ? text === expected
    : text.toLowerCase() === expected.toLowerCase();
}

/** The answers, or null when the output is not what was asked for. */
function answersIn(text: string): z.infer<typeof answersSchema> | null {
  try {
    return answersSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Line breaks and the shape of quotation marks do not matter, as in the app. */
const plain = (text: string) =>
  text
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/[“”]/g, '"')
    .replaceAll(/[‐‑–—]/g, '-')
    .trim();
