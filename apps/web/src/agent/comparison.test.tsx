import { carriers, isAnswerTo, merge, questionsOf, shared, type Carrier } from '@parity/carriers';
import type { QuotesView, ReviewItem, ReviewView, SubmissionView } from '@parity/contracts';
import type { Finding, ItemId, Value } from '@parity/coverage';
import { ParityTheme } from '@parity/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
  type Matcher,
} from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../routes';

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  // jsdom has no layout.
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
    },
  );
});
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ParityTheme>
        <RouterProvider router={router} />
      </ParityTheme>
    </QueryClientProvider>,
  );
  return router;
}
const refusal = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message, requestId: 'r1' } }, { status });
const button = (name: Matcher) => screen.getByRole('button', { name: name as string });
const ref = {
  policyId: 'p1',
  title: 'Juniper Street Bakery',
  expiresAt: '2026-12-20T12:00:00.000Z',
};

/** Answers as the API does: the questions come from `merge`, and nothing on the page knows them. */
function formServer(asked: readonly Carrier[], options: Partial<SubmissionView> = {}) {
  // Only a business that sells food is asked about deep frying.
  let answers: SubmissionView['answers'] = { business_type: 'bakery' };
  let currentPremiumCents: number | null = null;
  const saved: Record<string, unknown>[] = [];
  const view = (): SubmissionView => ({
    ...ref,
    currentPremiumCents,
    carriers: asked.map(({ id, name }) => ({ id, name })),
    questions: merge(asked, answers).questions.map(({ question, neededBy }) => {
      const base = { id: question.id, text: question.text, neededBy, hint: null };
      return question.type === 'choice'
        ? { ...base, type: question.type, options: [...question.options] }
        : { ...base, type: question.type };
    }),
    answers,
    example: null,
    ...options,
  });
  const save = (init: RequestInit) => {
    const body = JSON.parse(init.body as string) as {
      answers?: Record<string, boolean | number | string | null>;
      currentPremiumCents?: number | null;
    };
    saved.push(body);
    const changed = { ...answers, ...body.answers };
    answers = Object.fromEntries(
      Object.entries(changed).filter(([, answer]) => answer !== null),
    ) as typeof answers;
    if (body.currentPremiumCents !== undefined) currentPremiumCents = body.currentPremiumCents;
    return Response.json(view());
  };
  fetchMock.mockImplementation((url, init) => {
    if ((url as string).endsWith('/quotes')) return Promise.resolve(Response.json(quotesView));
    return Promise.resolve(init?.method === 'PATCH' ? save(init) : Response.json(view()));
  });
  return { saved, save, view };
}

const answerYes = (text: string, answer = 'Yes') => {
  const group = screen.getByRole('radiogroup', { name: text });
  fireEvent.click(within(group).getByRole('radio', { name: answer }));
};

const money = (dollars: number): Value => ({ status: 'stated', value: dollars * 100 });
const finding = (
  itemId: ItemId,
  result: Finding['result'],
  current: Value,
  quote: Value,
): Finding => ({ itemId, result, materiality: 'high', reason: `Why ${itemId}.`, current, quote });
const spoilage = finding('spoilage', 'reduced', money(50_000), money(10_000));
const deductible = finding('property_deductible', 'reduced', money(1_000), money(2_500));
const water = finding('water_backup', 'lost', money(25_000), { status: 'not_included' });
const auto = finding('hired_non_owned_auto', 'unclear', money(1_000_000), { status: 'unknown' });
const cyber = finding('cyber', 'gained', { status: 'not_included' }, money(25_000));
const contents = finding('contents', 'same', money(180_000), money(180_000));

const none = { lost: 0, reduced: 0, unclear: 0, improved: 0, gained: 0 };
const quotesView: QuotesView = {
  ...ref,
  currentPremiumCents: 3_476_00,
  quotes: [
    {
      carrier: { id: 'a', name: 'Alder' },
      result: { status: 'declined', reasons: ['Alder does not insure bakeries.'] },
    },
    {
      carrier: { id: 'b', name: 'Birch' },
      result: { status: 'incomplete', missing: [{ id: 'employees', text: 'How many people?' }] },
    },
    { carrier: { id: 'c', name: 'Cedar' }, result: { status: 'failed' } },
    {
      carrier: { id: 'd', name: 'Dogwood' },
      result: {
        status: 'quoted',
        premiumCents: 2_576_00,
        differenceCents: -900_00,
        counts: { ...none, lost: 1, reduced: 1 },
        problems: [spoilage, water],
        endorsements: [],
        open: 2,
      },
    },
  ],
};

describe('the form', () => {
  const deepFrying = 'Is food deep-fried on site?';
  const suppression = 'Is there an automatic fire suppression system over the fryers?';
  const employees = 'How many people work for the business?';

  it('shows a fourth carrier and its questions without any change here', async () => {
    const fourth: Carrier = {
      ...(carriers[0] as Carrier),
      id: 'fourth',
      name: 'Fourth',
      questions: [
        { ask: shared.contents_value },
        { ask: { id: 'has_generator', text: 'Is there a generator?', type: 'yes_no' } },
        {
          ask: {
            id: 'fuel',
            text: 'Which fuel does it use?',
            type: 'choice',
            options: [
              { value: 'diesel', label: 'Diesel' },
              { value: 'gas', label: 'Gas' },
            ],
          },
          when: { question: 'has_generator', is: true },
        },
      ],
    };
    const { saved } = formServer([...carriers, fourth]);
    open('/policies/p1/questions');
    await screen.findByRole('heading', { level: 1, name: 'One form for 4 carriers' });
    expect(screen.getByText(/^Fourth \d+$/)).toBeTruthy();
    expect(screen.getAllByText('Asked by Fourth')).toHaveLength(1);
    answerYes('Is there a generator?');
    await screen.findByRole('radiogroup', { name: 'Which fuel does it use?' });
    answerYes('Which fuel does it use?', 'Gas');
    await waitFor(() => {
      expect(saved.at(-1)).toEqual({ answers: { fuel: 'gas' } });
    });
  });

  it('knows every type of question that a carrier can ask', async () => {
    formServer(carriers);
    open('/policies/p1/questions');
    await screen.findByRole('heading', { level: 1 });
    const types = new Set(carriers.flatMap(questionsOf).map(({ ask }) => ask.type));
    expect([...types].sort()).toEqual(['choice', 'count', 'money', 'yes_no']);
    expect(isAnswerTo(shared.deep_frying, true)).toBe(true);
  });

  it('brings and removes a follow-up, says so, and keeps the focus and the typed text', async () => {
    formServer(carriers);
    open('/policies/p1/questions');
    const count = await screen.findByRole('textbox', { name: employees });
    answerYes(deepFrying);
    // The agent has gone on typing before the reply arrives.
    count.focus();
    fireEvent.change(count, { target: { value: '1,2' } });
    await screen.findByRole('radiogroup', { name: suppression });
    expect(screen.getByText(`1 new question: ${suppression}`)).toBeTruthy();
    expect(document.activeElement).toBe(count);
    expect(screen.getByRole('textbox', { name: employees })).toBe(count);
    expect((count as HTMLInputElement).value).toBe('1,2');

    answerYes(deepFrying, 'No');
    await waitFor(() => {
      expect(screen.queryByRole('radiogroup', { name: suppression })).toBeNull();
    });
    expect(screen.getByText('1 question no longer needed.')).toBeTruthy();
    expect((count as HTMLInputElement).value).toBe('1,2');
  });

  it('never has two requests under way, and drops the reply to an older answer', async () => {
    const { saved, save } = formServer(carriers);
    open('/policies/p1/questions');
    await screen.findByRole('radiogroup', { name: deepFrying });
    let finishFirst = () => {};
    fetchMock.mockImplementationOnce(
      (_, init) =>
        new Promise((resolve) => {
          finishFirst = () => {
            resolve(save(init as RequestInit));
          };
        }),
    );
    const calls = () => fetchMock.mock.calls.length;
    const before = calls();
    answerYes(deepFrying);
    await waitFor(() => {
      expect(calls()).toBe(before + 1);
    });
    answerYes(deepFrying, 'No');
    const count = screen.getByRole('textbox', { name: employees });
    fireEvent.change(count, { target: { value: '8' } });
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(calls(), 'the second waits for the first').toBe(before + 1);

    // The second reply is held back, so that the page has time to show the late first one.
    let finishSecond = () => {};
    fetchMock.mockImplementationOnce(
      (_, init) =>
        new Promise((resolve) => {
          finishSecond = () => {
            resolve(save(init as RequestInit));
          };
        }),
    );
    finishFirst();
    await waitFor(() => {
      expect(calls()).toBe(before + 2);
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByRole('radiogroup', { name: suppression })).toBeNull();

    finishSecond();
    await screen.findByText('Saved');
    expect(saved).toEqual([
      { answers: { deep_frying: true } },
      { answers: { deep_frying: false, employees: 8 } },
    ]);
    expect((count as HTMLInputElement).value).toBe('8');
  });

  it('removes a saved answer when the text is no longer one, and says what is wrong', async () => {
    const { saved } = formServer(carriers);
    open('/policies/p1/questions');
    const count = await screen.findByRole('textbox', { name: employees });
    fireEvent.change(count, { target: { value: 'eight' } });
    expect(count.getAttribute('aria-invalid'), 'not while typing').toBeNull();
    fireEvent.blur(count);
    expect(count.getAttribute('aria-invalid')).toBe('true');
    const ids = (count.getAttribute('aria-describedby') ?? '').split(' ');
    const help = ids.map((id) => document.getElementById(id)?.textContent).join(' ');
    expect(help).toContain('Enter a whole number.');
    await waitFor(() => {
      expect(saved).toEqual([{ answers: { employees: null } }]);
    });
  });

  it('keeps what could not be saved, and sends it again', async () => {
    const { saved } = formServer(carriers);
    open('/policies/p1/questions');
    await screen.findByRole('radiogroup', { name: deepFrying });
    fetchMock.mockResolvedValueOnce(refusal(503, 'UNAVAILABLE', 'Parity is busy.'));
    answerYes(deepFrying, 'No');
    expect((await screen.findByRole('alert')).textContent).toContain('Parity is busy.');
    fireEvent.click(button('Try again'));
    await waitFor(() => {
      expect(saved).toEqual([{ answers: { deep_frying: false } }]);
    });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  it('saves the last words before it shows the quotes', async () => {
    const { saved, save } = formServer(carriers);
    const router = open('/policies/p1/questions');
    const pays = await screen.findByRole('textbox', {
      name: 'What does the client pay now for a year?',
    });
    fireEvent.change(pays, { target: { value: '$3,476' } });
    let finish = () => {};
    fetchMock.mockImplementationOnce(
      (_, init) =>
        new Promise((resolve) => {
          finish = () => {
            resolve(save(init as RequestInit));
          };
        }),
    );
    await act(() => router.navigate('/policies/p1/quotes'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(fetchMock.mock.lastCall?.[1]?.method, 'the quotes wait').toBe('PATCH');
    finish();
    await screen.findByRole('heading', { name: 'Dogwood' });
    expect(saved).toEqual([{ currentPremiumCents: 3_476_00 }]);
    const order = fetchMock.mock.calls.map(([url, init]) => init?.method ?? url);
    expect(order.slice(-2)).toEqual(['PATCH', '/api/v1/policies/p1/quotes']);
  });

  it('points at the first missing answer, and still lets the agent go on', async () => {
    formServer(carriers);
    const router = open('/policies/p1/questions');
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(button('See the quotes'));
    await screen.findByText(/questions without an answer/);
    const first = screen.getByRole('radiogroup', {
      name: 'Does the business rent all of its premises?',
    });
    expect(first.contains(document.activeElement)).toBe(true);
    fireEvent.click(button('See the quotes without them'));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/policies/p1/quotes');
    });
  });

  it('offers example answers as such, and fills them in only when asked', async () => {
    const example = { answers: { deep_frying: true, employees: 8 }, currentPremiumCents: 3_476_00 };
    const { saved } = formServer(carriers, { example });
    open('/policies/p1/questions');
    const count = await screen.findByRole('textbox', { name: employees });
    expect((count as HTMLInputElement).value).toBe('');
    expect(screen.getByText('Example data')).toBeTruthy();
    fireEvent.click(button('Use example answers'));
    expect((count as HTMLInputElement).value).toBe('8');
    await screen.findByRole('radiogroup', { name: suppression });
    expect(saved).toEqual([example]);
  });

  it('shows the confirmed value as a hint, and leaves the answer empty', async () => {
    formServer(carriers, {
      questions: [
        {
          id: 'contents_value',
          text: 'Value?',
          type: 'money',
          neededBy: ['northgale'],
          hint: { itemId: 'contents', value: money(180_000) },
        },
      ],
    });
    open('/policies/p1/questions');
    const field = await screen.findByRole('textbox', { name: 'Value?' });
    expect((field as HTMLInputElement).value).toBe('');
    expect(screen.getByText('$180,000')).toBeTruthy();
  });

  it('shows the page for an ended demo when an answer comes too late', async () => {
    formServer(carriers);
    open('/policies/p1/questions');
    await screen.findByRole('radiogroup', { name: deepFrying });
    fetchMock.mockImplementation(() =>
      Promise.resolve(refusal(401, 'SESSION_ENDED', 'This demo has ended.')),
    );
    answerYes(deepFrying);
    await screen.findByRole('heading', { name: 'This demo has ended' });
  });
});

it.each([
  [409, 'POLICY_NOT_CONFIRMED', 'Confirm the policy first'],
  [409, 'POLICY_NOT_READ', 'This policy has not been read yet'],
  [401, 'SESSION_ENDED', 'This demo has ended'],
])('explains a %i instead of an empty page', async (status, code, title) => {
  for (const path of ['questions', 'quotes', 'quotes/northgale']) {
    fetchMock.mockImplementation(() => Promise.resolve(refusal(status, code, 'No.')));
    open(`/policies/p1/${path}`);
    await screen.findByRole('heading', { name: title });
    cleanup();
  }
});

describe('the quotes', () => {
  it('show each carrier by itself, with a reason where there is no price', async () => {
    fetchMock.mockResolvedValue(Response.json(quotesView));
    open('/policies/p1/quotes');
    await screen.findByRole('heading', { level: 1, name: '1 quote beside today’s policy' });
    const cards = screen.getAllByRole('listitem').filter((item) => item.className === 'quote');
    const [alder, birch, cedar, dogwood] = cards.map((card) => card.textContent);
    expect(alder).toContain('DeclinedAlder does not insure bakeries.');
    expect(birch).toContain('Needs 1 more answer');
    expect(screen.getByRole('link', { name: 'How many people?' }).getAttribute('href')).toBe(
      '/policies/p1/questions#employees',
    );
    expect(cedar).toContain('It does not affect the others.');
    expect(dogwood).toContain('$2,576 a year$900 less than today');
    expect(dogwood).toContain('2 of 18 items differ from today');
    expect(dogwood).toContain('Reduced. $50,000 today, $10,000 in this quote');
    expect(dogwood).toContain('Lost. $25,000 today, not covered in this quote');
    expect(dogwood).toContain('2 items to resolve');
    expect(document.body.textContent).not.toMatch(
      /fully covered|same cover|apples to apples|best|cheapest|recommended/i,
    );
  });
});

describe('a review', () => {
  const notOffered = { offered: false, reason: 'Dogwood does not offer this.' } as const;
  const itemOf = (item: Finding, more: Partial<ReviewItem> = {}): ReviewItem => ({
    finding: item,
    canSupply: false,
    isSupplied: false,
    acceptance: null,
    restore: null,
    ...more,
  });
  const restorable = itemOf(spoilage, {
    restore: {
      offered: true,
      options: [
        {
          endorsementId: 'spoilage_50k',
          label: 'Spoilage increased to $50,000',
          matchesCurrent: true,
          makesWorse: ['cyber'],
          changeCents: 185_00,
          premiumCents: 2_761_00,
        },
      ],
    },
  });
  const lost = itemOf(water, { restore: notOffered });
  const acceptance = { reason: 'No cellar', current: water.current, quote: water.quote };
  const openItem = (itemId: ItemId) => ({ rule: 'loss_not_resolved', itemId }) as const;

  const reviewOf = (
    items: ReviewItem[],
    blocks: Extract<ReviewView['result'], { status: 'quoted' }>['blocks'],
    more: object = {},
  ): ReviewView => ({
    ...ref,
    currentPremiumCents: 3_476_00,
    carrier: { id: 'd', name: 'Dogwood' },
    result: {
      status: 'quoted',
      premiumCents: 2_576_00,
      differenceCents: -900_00,
      breakdown: [{ label: 'Base premium', amountCents: 2_576_00 }],
      endorsements: [],
      items,
      blocks,
      ...more,
    },
  });
  const start = reviewOf(
    [
      restorable,
      itemOf(deductible, { restore: notOffered }),
      lost,
      itemOf(cyber),
      itemOf(contents),
    ],
    [openItem('spoilage'), openItem('property_deductible'), openItem('water_backup')],
  );
  const card = (name: string) =>
    within(screen.getByRole('heading', { level: 3, name }).closest('li') as HTMLElement);

  async function openReview(view = start) {
    fetchMock.mockResolvedValueOnce(Response.json(view));
    open('/policies/p1/quotes/d');
    await screen.findByRole('heading', { level: 1, name: 'Dogwood’s quote' });
  }
  const lastCall = () => {
    const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
    return [init?.method, url, init?.body && (JSON.parse(init.body as string) as unknown)];
  };

  it('lists the differences in the order given, in words, and counts the rest', async () => {
    await openReview();
    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(['Spoilage', 'Property deductible', 'Water backup', 'Cyber incident']);
    expect(card('Spoilage').getByText('Reduced')).toBeTruthy();
    expect(card('Spoilage').getByText('Why spoilage.')).toBeTruthy();
    expect(card('Spoilage').getByText('$50,000')).toBeTruthy();
    expect(card('Spoilage').getByText('$10,000')).toBeTruthy();
    // A higher deductible is worse, which "reduced" alone does not say.
    expect(card('Property deductible').getByText('Reduced: the client pays more')).toBeTruthy();
    expect(screen.getByText('1 item without a difference')).toBeTruthy();
    expect(screen.queryByText(/Ready for the client/)).toBeNull();
  });

  it('shows the price and what gets worse before an endorsement is added', async () => {
    await openReview();
    const spoiled = card('Spoilage');
    expect(spoiled.getByText(/\$185 more a year, so \$2,761 in all/)).toBeTruthy();
    expect(spoiled.getByText('Makes worse: Cyber incident')).toBeTruthy();
    const after = reviewOf(
      [itemOf(deductible, { restore: notOffered }), lost, itemOf(cyber), itemOf(contents)],
      [openItem('property_deductible'), openItem('water_backup')],
      {
        premiumCents: 2_761_00,
        endorsements: [
          { id: 'spoilage_50k', label: 'Spoilage increased to $50,000', priceCents: 185_00 },
        ],
      },
    );
    fetchMock.mockResolvedValueOnce(Response.json(after));
    fireEvent.click(spoiled.getByRole('button', { name: 'Add: Spoilage increased to $50,000' }));
    await screen.findByText(
      'Endorsement added. The price is now $2,761 a year. 2 left to resolve.',
    );
    expect(lastCall()).toEqual([
      'PUT',
      '/api/v1/policies/p1/reviews/d/endorsements/spoilage_50k',
      undefined,
    ]);
    expect(document.activeElement?.textContent).toBe('Property deductible');

    fetchMock.mockResolvedValueOnce(Response.json(start));
    fireEvent.click(button('Remove: Spoilage increased to $50,000'));
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe('Spoilage');
    });
    expect(lastCall()[0]).toBe('DELETE');
  });

  it('sends the two values that the agent saw with the reason', async () => {
    const ready = reviewOf([itemOf(water, { restore: notOffered, acceptance })], []);
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    const reason = screen.getByRole('textbox', { name: 'Why is this acceptable for the client?' });
    expect(document.activeElement).toBe(reason);
    fireEvent.click(button('Ask the client to accept'));
    expect(screen.getByText('Enter a reason.')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(Response.json(ready));
    fireEvent.change(reason, { target: { value: 'No cellar' } });
    fireEvent.click(button('Ask the client to accept'));
    await screen.findByText('Ready for the client to review and sign');
    expect(lastCall()).toEqual([
      'PUT',
      '/api/v1/policies/p1/reviews/d/acceptances/water_backup',
      acceptance,
    ]);
    expect(document.activeElement?.id).toBe('ready');
    expect(screen.getByText('The client has to accept 1 loss in writing:')).toBeTruthy();
    expect(button('Withdraw: Water backup')).toBeTruthy();
  });

  it('says that values changed, and loads the new ones', async () => {
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'No cellar' } });
    const changed = { ...water, current: money(40_000) };
    fetchMock
      .mockResolvedValueOnce(refusal(409, 'VALUES_CHANGED', 'The values have changed.'))
      .mockResolvedValueOnce(
        Response.json(
          reviewOf([itemOf(changed, { restore: notOffered })], [openItem('water_backup')]),
        ),
      );
    fireEvent.click(button('Ask the client to accept'));
    expect((await screen.findByRole('alert')).textContent).toBe('The values have changed.');
    await card('Water backup').findByText('$40,000');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe('No cellar');
  });

  it('says why an accepted loss is open again', async () => {
    const stale = { ...acceptance, current: money(10_000) };
    await openReview(
      reviewOf(
        [itemOf(water, { restore: notOffered, acceptance: stale })],
        [openItem('water_backup')],
      ),
    );
    expect(screen.getByText(/Open again: a value changed\./).textContent).toContain('$10,000');
    expect(screen.queryByRole('button', { name: /Withdraw/ })).toBeNull();
  });

  it('takes a value from the carrier, and shows that the agent supplied it', async () => {
    const block = { rule: 'value_unclear', itemId: 'hired_non_owned_auto' } as const;
    await openReview(reviewOf([itemOf(auto, { canSupply: true, restore: notOffered })], [block]));
    expect(screen.queryByRole('button', { name: /accept/ })).toBeNull();
    expect(screen.queryByText('I cannot tell from this policy')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'It states an amount' }));
    const amount = await screen.findByRole('textbox', { name: 'Amount in dollars' });
    fireEvent.change(amount, { target: { value: '1,000,000' } });
    const same = { ...auto, result: 'same', quote: money(1_000_000) } as const;
    fetchMock.mockResolvedValueOnce(
      Response.json(reviewOf([itemOf(same, { canSupply: true, isSupplied: true })], [])),
    );
    fireEvent.click(button('Save this value'));
    await screen.findByText('Supplied by you');
    expect(lastCall()).toEqual([
      'PUT',
      '/api/v1/policies/p1/reviews/d/supplied/hired_non_owned_auto',
      money(1_000_000),
    ]);
    expect(button('Remove value: Hired and non-owned auto')).toBeTruthy();
  });

  it('sends the agent to the policy when its own value is the unknown one', async () => {
    const unknown = { ...spoilage, result: 'unclear', current: { status: 'unknown' } } as const;
    await openReview(
      reviewOf(
        [itemOf(unknown, { restore: notOffered })],
        [{ rule: 'value_unclear', itemId: 'spoilage' }],
      ),
    );
    expect(screen.getByRole('link', { name: 'Find it in the policy' }).getAttribute('href')).toBe(
      '/policies/p1#spoilage',
    );
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('links to the question that decides a cover', async () => {
    const restore = {
      offered: false,
      reason: 'This follows an answer.',
      question: 'contents_value',
    };
    const less = { ...contents, result: 'reduced', quote: money(100_000) } as const;
    await openReview(
      reviewOf([itemOf(less, { restore } as Partial<ReviewItem>)], [openItem('contents')]),
    );
    expect(screen.getByRole('link', { name: 'Change the answer' }).getAttribute('href')).toBe(
      '/policies/p1/questions#contents_value',
    );
  });

  it('shows the last decision when the agent makes two quickly', async () => {
    await openReview();
    const middle = { ...start, result: { ...start.result, premiumCents: 2_000_00 } } as ReviewView;
    const last = { ...start, result: { ...start.result, premiumCents: 2_100_00 } } as ReviewView;
    let finish = () => {};
    fetchMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => {
              resolve(Response.json(middle));
            };
          }),
      )
      .mockResolvedValueOnce(Response.json(last));
    const add = button('Add: Spoilage increased to $50,000');
    fireEvent.click(add);
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'No cellar' } });
    fireEvent.click(button('Ask the client to accept'));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(fetchMock, 'the second waits').toHaveBeenCalledTimes(2);
    finish();
    await waitFor(() => {
      expect(screen.getAllByText('$2,100')).toHaveLength(2);
    });
  });
});
