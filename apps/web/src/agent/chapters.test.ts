import type { FormQuestion } from '@parity/contracts';
import { expect, it } from 'vitest';

import { chaptersOf } from './chapters';

const ask = (id: string, chapter: string, cause?: string): FormQuestion => ({
  id,
  text: id,
  type: 'yes_no',
  neededBy: ['a'],
  hint: null,
  chapter,
  followUp: cause ? { question: cause, because: `Because of ${cause}` } : null,
});
const shown = (...questions: FormQuestion[]) =>
  chaptersOf({ chapters: ['one', 'two'].map((id) => ({ id, title: id })), questions }).map(
    (chapter) =>
      chapter.questions.map(({ question, isUnder }) => `${isUnder ? '> ' : ''}${question.id}`),
  );

it('puts a follow-up, and what follows it, under its cause', () => {
  expect(
    shown(ask('c', 'one', 'b'), ask('a', 'one'), ask('z', 'one'), ask('b', 'one', 'a')),
  ).toEqual([['a', '> b', '> c', 'z'], [], ['current_premium']]);
});

it('lets one stand by itself when its cause is in another chapter or not asked', () => {
  expect(shown(ask('a', 'one'), ask('b', 'two', 'a'), ask('c', 'two', 'gone'))).toEqual([
    ['a'],
    ['b', 'c'],
    ['current_premium'],
  ]);
});

it('never loses questions that only follow each other', () => {
  expect(shown(ask('a', 'one', 'b'), ask('b', 'one', 'a'))[0]).toEqual(['a', '> b']);
});
