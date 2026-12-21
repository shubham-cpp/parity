import {
  carriers,
  chapters,
  isAnswerTo,
  juniperStreetBakery,
  merge,
  questionsOf,
  shared,
} from '@parity/carriers';
import type { Carrier } from '@parity/carriers';
import type { QuotesView, ReviewItem, ReviewView, SubmissionView } from '@parity/contracts';
import type { Finding, ItemId, Value } from '@parity/coverage';
import { ParityTheme } from '@parity/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Matcher } from '@testing-library/react';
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

function open(path: string, client = new QueryClient()) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={client}>
      <ParityTheme>
        <RouterProvider router={router} />
      </ParityTheme>
    </QueryClientProvider>,
  );
  return router;
}
const refusal = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message, requestId: 'r1' } }, { status });
const changedElsewhere = () => refusal(409, 'CASE_CHANGED', 'Nothing was saved.');
const pause = (ms: number) =>
  act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, ms);
      }),
  );
const button = (name: Matcher) => screen.getByRole('button', { name: name as string });
const ref = {
  policyId: 'p1',
  title: 'Juniper Street Bakery',
  expiresAt: '2026-12-20T12:00:00.000Z',
  sent: null,
  prepared: { values: false, answers: false },
  revision: 18,
};

it.each([
  [{ values: true, answers: true }, /values of the current policy and the answers about/, 1],
  [{ values: true, answers: false }, /filled in the values of the current policy, so/, 1],
  [{ values: false, answers: true }, /filled in the answers about the business, so/, 0],
])('says what the demo filled in: %o', async (prepared, text, links) => {
  formServer(carriers, { prepared });
  open('/policies/p1/questions');
  await screen.findByText(text);
  expect(screen.queryAllByRole('link', { name: 'See the values' })).toHaveLength(links);
  expect(screen.queryByRole('link', { name: 'See the answers' })).toBeNull();
});

/** Answers as the API does: the questions come from `merge`, and nothing on the page knows them. */
function formServer(
  asked: readonly Carrier[],
  options: Partial<SubmissionView> = {},
  answers: SubmissionView['answers'] = { business_type: 'bakery' },
) {
  let currentPremiumCents: number | null = null;
  let { revision } = ref;
  const saved: Record<string, unknown>[] = [];
  const view = (): SubmissionView => ({
    ...ref,
    revision,
    currentPremiumCents,
    carriers: asked.map(({ id, name }) => ({ id, name })),
    chapters: chapters.filter(({ id }) =>
      merge(asked, answers).questions.some(({ question }) => question.chapter === id),
    ),
    questions: merge(asked, answers).questions.map(({ question, neededBy, followUp }) => {
      const { id, text, chapter } = question;
      const base = { id, text, chapter, neededBy, followUp, hint: null };
      return question.type === 'choice'
        ? { ...base, type: question.type, options: [...question.options] }
        : { ...base, type: question.type };
    }),
    answers,
    printedPremiumCents: 3_476_00,
    example: null,
    ...options,
  });
  interface Change {
    answers?: Record<string, boolean | number | string | null>;
    currentPremiumCents?: number | null;
  }
  const store = (body: Change) => {
    revision += 1;
    const changed = { ...answers, ...body.answers };
    answers = Object.fromEntries(
      Object.entries(changed).filter(([, answer]) => answer !== null),
    ) as typeof answers;
    if (body.currentPremiumCents !== undefined) currentPremiumCents = body.currentPremiumCents;
  };
  /** As the API does, it refuses a change to another revision than the newest. */
  const save = (url: unknown, init?: RequestInit) => {
    if (!(url as string).endsWith(`?revision=${revision}`)) return changedElsewhere();
    const body = JSON.parse(init?.body as string) as Change;
    saved.push(body as Record<string, unknown>);
    store(body);
    return Response.json(view());
  };
  fetchMock.mockImplementation((url, init) => {
    if ((url as string).endsWith('/quotes')) return Promise.resolve(Response.json(quotesView));
    return Promise.resolve(init?.method === 'PATCH' ? save(url, init) : Response.json(view()));
  });
  return { saved, save, store, view };
}

/** A reply that comes only when the test wants it. */
function heldBack(reply: (...request: Parameters<typeof fetch>) => Response) {
  let finish = () => {};
  fetchMock.mockImplementationOnce(
    (...request) =>
      new Promise((resolve) => {
        finish = () => {
          resolve(reply(...request));
        };
      }),
  );
  return () => {
    finish();
  };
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
        worstOpen: { itemId: 'spoilage', restoreCents: 185_00 },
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

  const inventory =
    'At the busiest time of year, what is the refrigerated and frozen inventory worth?';
  const answerAfter = (group: HTMLElement) =>
    fireEvent.click(within(group).getByRole('radio', { name: 'Bakery' }));
  const chapter = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title} `) });

  it('shows a fourth carrier and its questions without any change here', async () => {
    const fourth: Carrier = {
      ...(carriers[0] as Carrier),
      id: 'fourth',
      name: 'Fourth',
      questions: [
        { ask: shared.contents_value },
        {
          ask: {
            id: 'has_generator',
            text: 'Is there a generator?',
            clientText: 'Do you have a generator?',
            chapter: 'property',
            type: 'yes_no',
          },
        },
        {
          ask: {
            id: 'fuel',
            text: 'Which fuel does it use?',
            clientText: 'Which fuel does it use?',
            chapter: 'property',
            type: 'choice',
            options: [
              { value: 'diesel', label: 'Diesel' },
              { value: 'gas', label: 'Gas' },
            ],
          },
          when: { question: 'has_generator', is: true },
          because: 'Because there is a generator',
        },
      ],
    };
    const { saved } = formServer([...carriers, fourth]);
    open('/policies/p1/questions');
    await screen.findByRole('heading', { level: 1, name: 'One form for 4 carriers' });
    expect(button(/^Fourth Needs \d+ more$/)).toBeTruthy();
    fireEvent.click(chapter('Property'));
    expect(screen.getAllByText('Asked by Fourth')).toHaveLength(1);
    answerYes('Is there a generator?');
    const fuel = await screen.findByRole('radiogroup', { name: 'Which fuel does it use?' });
    expect(fuel.closest('.question')?.textContent).toMatch(/^Because there is a generator/);
    expect(screen.getByText('1 new question: Which fuel does it use?')).toBeTruthy();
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
    expect([...types].toSorted()).toEqual(['choice', 'count', 'money', 'yes_no']);
    expect(isAnswerTo(shared.deep_frying, true)).toBe(true);
  });

  it('brings and removes a follow-up, says so, and keeps the focus and the typed text', async () => {
    formServer(carriers);
    open('/policies/p1/questions#deep_frying');
    const count = await screen.findByRole('textbox', { name: inventory });
    answerYes(deepFrying);
    // The agent has gone on typing before the reply arrives.
    count.focus();
    fireEvent.change(count, { target: { value: '0' } });
    await screen.findByRole('radiogroup', { name: suppression });
    expect(screen.getByText(`1 new question: ${suppression}`)).toBeTruthy();
    expect(document.activeElement).toBe(count);
    expect(screen.getByRole('textbox', { name: inventory })).toBe(count);
    expect((count as HTMLInputElement).value).toBe('0');

    answerYes(deepFrying, 'No');
    await waitFor(() => {
      expect(screen.queryByRole('radiogroup', { name: suppression })).toBeNull();
    });
    expect(screen.getByText('1 question no longer needed.')).toBeTruthy();
    expect((count as HTMLInputElement).value).toBe('0');
  });

  it('never has two requests under way, and drops the reply to an older answer', async () => {
    const { saved, save } = formServer(carriers);
    open('/policies/p1/questions#deep_frying');
    await screen.findByRole('radiogroup', { name: deepFrying });
    const finishFirst = heldBack(save);
    const calls = () => fetchMock.mock.calls.length;
    const before = calls();
    answerYes(deepFrying);
    await waitFor(() => {
      expect(calls()).toBe(before + 1);
    });
    answerYes(deepFrying, 'No');
    const count = screen.getByRole('textbox', { name: inventory });
    fireEvent.change(count, { target: { value: '0' } });
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 600);
        }),
    );
    expect(calls(), 'the second waits for the first').toBe(before + 1);

    // The second reply is held back, so that the page has time to show the late first one.
    const finishSecond = heldBack(save);
    finishFirst();
    await waitFor(() => {
      expect(calls()).toBe(before + 2);
    });
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 50);
        }),
    );
    expect(screen.queryByRole('radiogroup', { name: suppression })).toBeNull();

    finishSecond();
    await screen.findByText('Saved');
    expect(saved).toEqual([
      { answers: { deep_frying: true } },
      { answers: { deep_frying: false, perishable_stock_value: 0 } },
    ]);
    expect((count as HTMLInputElement).value).toBe('0');
  });

  it('keeps the saved answer while the text is not one, and says so', async () => {
    const { saved, store } = formServer(carriers);
    store({ answers: { employees: 8 } });
    open('/policies/p1/questions#employees');
    const count = await screen.findByRole('textbox', { name: employees });
    // "12" is still waiting to be saved when the text becomes wrong.
    fireEvent.change(count, { target: { value: '12' } });
    fireEvent.change(count, { target: { value: '12 or so' } });
    expect(count.getAttribute('aria-invalid'), 'not while typing').toBeNull();
    fireEvent.blur(count);
    expect(count.getAttribute('aria-invalid')).toBe('true');
    const ids = (count.getAttribute('aria-describedby') ?? '').split(' ');
    const help = ids.map((id) => document.getElementById(id)?.textContent).join(' ');
    expect(help).toContain('Enter a whole number.');
    expect(help).toContain('Until then, the saved answer is still 8.');
    await pause(600);
    expect(saved).toEqual([]);
    expect(screen.getByText('1 answer not saved')).toBeTruthy();

    fireEvent.change(count, { target: { value: '' } });
    await waitFor(() => {
      expect(saved).toEqual([{ answers: { employees: null } }]);
    });
  });

  it('stays on the page until an answer is right, or the agent gives it up', async () => {
    formServer(carriers);
    const router = open('/policies/p1/questions#employees');
    const count = await screen.findByRole('textbox', { name: employees });
    fireEvent.change(count, { target: { value: '35k' } });
    await act(() => router.navigate('/policies/p1'));
    expect((await screen.findByRole('alert')).textContent).toContain(employees);
    expect(router.state.location.pathname).toBe('/policies/p1/questions');
    fireEvent.click(button('Stay here'));
    expect(document.activeElement).toBe(count);
    expect(screen.queryByRole('alert')).toBeNull();
    await act(() => router.navigate('/policies/p1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/policies/p1');
    });
  });

  it('stays on the page after a failed save, and leaves once it is saved', async () => {
    const { saved } = formServer(carriers);
    const router = open('/policies/p1/questions#deep_frying');
    await screen.findByRole('radiogroup', { name: deepFrying });
    fetchMock.mockResolvedValueOnce(refusal(503, 'UNAVAILABLE', 'Parity is busy.'));
    answerYes(deepFrying, 'No');
    await act(() => router.navigate('/policies/p1/quotes'));
    expect((await screen.findByRole('alert')).textContent).toContain('Parity is busy.');
    expect(button('Leave without saving')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/policies/p1/questions');
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    fireEvent.click(button('Try again'));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/policies/p1/quotes');
    });
    expect(saved).toEqual([{ answers: { deep_frying: false } }]);
  });

  it('sends nothing more when the agent leaves without saving', async () => {
    const { saved } = formServer(carriers);
    const router = open('/policies/p1/questions#deep_frying');
    await screen.findByRole('radiogroup', { name: deepFrying });
    fetchMock.mockResolvedValueOnce(refusal(503, 'UNAVAILABLE', 'Parity is busy.'));
    answerYes(deepFrying, 'No');
    await act(() => router.navigate('/policies/p1/quotes'));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave without saving' }));
    await screen.findByRole('heading', { level: 1, name: /beside today/ });
    expect(saved).toEqual([]);
  });

  it('names the revision of the reply before it, so one person never competes with themselves', async () => {
    const { saved } = formServer(carriers);
    open('/policies/p1/questions#deep_frying');
    await screen.findByRole('radiogroup', { name: deepFrying });
    for (const answer of ['Yes', 'No', 'Yes']) {
      answerYes(deepFrying, answer);
      await waitFor(() => {
        expect(screen.getByText('Saved')).toBeTruthy();
      });
    }
    expect(saved).toHaveLength(3);
    const urls = fetchMock.mock.calls.flatMap(([url, init]) => (init?.method ? [url] : []));
    expect(urls).toEqual([18, 19, 20].map((n) => `/api/v1/policies/p1/submission?revision=${n}`));
  });

  it('never saves over an answer from another window without asking', async () => {
    const { saved, store } = formServer(carriers);
    store({ answers: { employees: 8 } });
    open('/policies/p1/questions#employees');
    const count = await screen.findByRole('textbox', { name: employees });
    store({ answers: { employees: 80, deep_frying: false } });
    fireEvent.change(count, { target: { value: '12' } });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('You entered: 12. Saved now: 80.');
    expect((count as HTMLInputElement).value).toBe('12');
    // What nobody entered here is the newest.
    fireEvent.click(chapter('Food and kitchen'));
    const group = within(screen.getByRole('radiogroup', { name: deepFrying }));
    expect(group.getByRole<HTMLInputElement>('radio', { name: 'No' }).checked).toBe(true);

    // Typing on saves nothing either. What was entered is still there.
    fireEvent.click(chapter('People and driving'));
    const again = screen.getByRole<HTMLInputElement>('textbox', { name: employees });
    expect(again.value).toBe('12');
    fireEvent.change(again, { target: { value: '13' } });
    await pause(600);
    expect(saved).toEqual([]);
    expect(screen.getByRole('alert').textContent).toContain('You entered: 13.');
    fireEvent.click(button('Save what I entered'));
    await waitFor(() => {
      expect(saved).toEqual([{ answers: { employees: 13 } }]);
    });
    expect(document.activeElement).toBe(again);
  });

  it('drops what was entered when the agent prefers the newer answers', async () => {
    const { saved, store } = formServer(carriers);
    open('/policies/p1/questions#employees');
    const count = await screen.findByRole('textbox', { name: employees });
    store({ answers: { employees: 80 } });
    fireEvent.change(count, { target: { value: '12' } });
    await screen.findByRole('alert');
    fireEvent.click(button('Use the saved answers'));
    expect((count as HTMLInputElement).value).toBe('80');
    await screen.findByText('Saved');
    expect(saved).toEqual([]);
  });

  it('loads the true state after a lost reply, and sees that it was saved', async () => {
    const { saved, save } = formServer(carriers);
    open('/policies/p1/questions#deep_frying');
    await screen.findByRole('radiogroup', { name: deepFrying });
    fetchMock.mockImplementationOnce((url, init) => {
      save(url, init); // the request arrived, and the reply did not
      return Promise.reject(new TypeError('Failed to fetch'));
    });
    answerYes(deepFrying);
    await screen.findByRole('radiogroup', { name: suppression });
    await screen.findByText('Saved');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/changed in another window/)).toBeNull();
    expect(saved).toEqual([{ answers: { deep_frying: true } }]);
  });

  it('lets a save that was lost and arrives late lose', async () => {
    const { saved, save } = formServer(carriers);
    open('/policies/p1/questions#employees');
    const count = await screen.findByRole('textbox', { name: employees });
    let late: Parameters<typeof fetch> | undefined;
    fetchMock.mockImplementationOnce((...request) => {
      late = request;
      return Promise.reject(new TypeError('Failed to fetch'));
    });
    fireEvent.change(count, { target: { value: '8' } });
    await screen.findByRole('alert');
    fireEvent.change(count, { target: { value: '9' } });
    await screen.findByText('Saved');
    expect(late && save(...late).status).toBe(409);
    expect(saved).toEqual([{ answers: { employees: 9 } }]);
  });

  it('keeps the newest entry when an older one could not be saved', async () => {
    const { saved } = formServer(carriers);
    open('/policies/p1/questions#deep_frying');
    await screen.findByRole('radiogroup', { name: deepFrying });
    const fail = heldBack(() => refusal(503, 'UNAVAILABLE', 'Parity is busy.'));
    answerYes(deepFrying);
    await pause(20);
    answerYes(deepFrying, 'No');
    await pause(20);
    fail();
    await screen.findByRole('alert');
    fireEvent.click(button('Try again'));
    await waitFor(() => {
      expect(saved).toEqual([{ answers: { deep_frying: false } }]);
    });
  });

  it('saves the last words when the page is closed, also behind a request under way', async () => {
    const { save } = formServer(carriers);
    open('/policies/p1/questions#employees');
    const count = await screen.findByRole('textbox', { name: employees });
    fireEvent.change(count, { target: { value: '8' } });
    const finish = heldBack(save);
    window.dispatchEvent(new Event('pagehide'));
    const last = () => {
      const [url, init] = fetchMock.mock.lastCall ?? [];
      return [url, init?.keepalive, init?.body];
    };
    const at = '/api/v1/policies/p1/submission?revision=';
    expect(last()).toEqual([`${at}18`, true, '{"answers":{"employees":8}}']);

    fireEvent.change(count, { target: { value: '9' } });
    window.dispatchEvent(new Event('pagehide'));
    expect(last()).toEqual([`${at}19`, true, '{"answers":{"employees":9}}']);
    finish();
  });

  it('shows that an answer from before counts again when its question comes back', async () => {
    formServer(carriers);
    open('/policies/p1/questions#deep_frying');
    await screen.findByRole('radiogroup', { name: deepFrying });
    answerYes(deepFrying);
    await screen.findByRole('radiogroup', { name: suppression });
    answerYes(suppression);
    await screen.findByText('Saved');
    answerYes(deepFrying, 'No');
    await waitFor(() => {
      expect(screen.queryByRole('radiogroup', { name: suppression })).toBeNull();
    });
    answerYes(deepFrying);
    await screen.findByText(/This is your answer from before/);
    expect(screen.getByText(/1 question still has your answer from before/)).toBeTruthy();
    answerYes(suppression, 'No');
    expect(screen.queryByText(/This is your answer from before/)).toBeNull();
  });

  it('keeps what could not be saved, and sends it again', async () => {
    const { saved } = formServer(carriers);
    open('/policies/p1/questions#deep_frying');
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
    const router = open('/policies/p1/questions#current_premium');
    const pays = await screen.findByRole('textbox', {
      name: 'What does the client pay now for a year?',
    });
    fireEvent.change(pays, { target: { value: '$3,476' } });
    const finish = heldBack(save);
    await act(() => router.navigate('/policies/p1/quotes'));
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 50);
        }),
    );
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
    const example = {
      answers: { business_type: 'bakery', deep_frying: true, employees: 8 },
      currentPremiumCents: 3_476_00,
    };
    const { saved } = formServer(carriers, { example }, {});
    open('/policies/p1/questions#employees');
    const count = await screen.findByRole('textbox', { name: employees });
    expect((count as HTMLInputElement).value).toBe('');
    expect(screen.getByText('Example data.')).toBeTruthy();
    fireEvent.click(button('Use example answers'));
    expect((count as HTMLInputElement).value).toBe('8');
    fireEvent.click(chapter('Food and kitchen'));
    await screen.findByRole('radiogroup', { name: suppression });
    expect(saved).toEqual([example]);
    expect(screen.queryByText(/your answer from before/)).toBeNull();
  });

  it('asks before example answers replace what was typed', async () => {
    const example = { answers: { employees: 8 }, currentPremiumCents: 3_476_00 };
    formServer(carriers, { example });
    open('/policies/p1/questions#employees');
    const count = await screen.findByRole<HTMLInputElement>('textbox', { name: employees });
    fireEvent.change(count, { target: { value: '80' } });
    fireEvent.click(button('Use example answers'));
    expect(count.value).toBe('80');
    fireEvent.click(button('Keep my answers'));
    expect(count.value).toBe('80');
    expect(document.activeElement).toBe(button('Use example answers'));
    fireEvent.click(button('Use example answers'));
    fireEvent.click(button('Replace my answers'));
    expect(count.value).toBe('8');
    expect(document.activeElement).toBe(button('Use example answers'));
    fireEvent.click(chapter('What the client has now'));
    expect(screen.getByText(/^Annual premium printed on/).textContent).toContain('$3,476');
  });

  it('shows the confirmed value as a hint, and leaves the answer empty', async () => {
    formServer(carriers, {
      questions: [
        {
          id: 'contents_value',
          text: 'Value?',
          type: 'money',
          neededBy: ['northgale'],
          chapter: 'property',
          followUp: null,
          hint: { itemId: 'spoilage', value: money(50_000), isSameAmount: false },
        },
      ],
    });
    open('/policies/p1/questions');
    const field = await screen.findByRole('textbox', { name: 'Value?' });
    expect((field as HTMLInputElement).value).toBe('');
    expect(screen.getByText('$50,000')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Same as the policy/ })).toBeNull();
  });

  it('takes over the amount of the policy only when the agent says so', async () => {
    const { view } = formServer(carriers);
    const questions = view().questions.map((question) =>
      question.id === 'contents_value'
        ? {
            ...question,
            hint: { itemId: 'contents' as const, value: money(180_000), isSameAmount: true },
          }
        : question,
    );
    const { saved } = formServer(carriers, { questions });
    open('/policies/p1/questions#contents_value');
    const field = await screen.findByRole<HTMLInputElement>('textbox', {
      name: shared.contents_value.text,
    });
    expect(field.value).toBe('');
    fireEvent.click(button('Same as the policy: $180,000'));
    expect(field.value).toBe('180,000');
    expect(document.activeElement).toBe(field);
    expect(screen.queryByRole('button', { name: /Same as the policy/ })).toBeNull();
    await waitFor(() => {
      expect(saved).toEqual([{ answers: { contents_value: 180_000_00 } }]);
    });
  });

  it('says where a follow-up is when it belongs to another chapter', async () => {
    formServer(carriers, {}, { rents_premises: true });
    open('/policies/p1/questions');
    answerAfter(await screen.findByRole('radiogroup', { name: 'What kind of business is it?' }));
    await screen.findByText(`1 new question in “Food and kitchen”: ${deepFrying}`);
    const food = chapter('Food and kitchen');
    expect(food.textContent).toBe('Food and kitchen 0 of 4, 1 new');
    expect(screen.queryByRole('radiogroup', { name: deepFrying })).toBeNull();
    fireEvent.click(food);
    const frying = screen.getByRole('radiogroup', { name: deepFrying });
    expect(frying.closest('.question')?.textContent).toMatch(/^Because the business sells food/);
    expect(food.textContent).toBe('Food and kitchen 0 of 4');

    answerYes(deepFrying);
    const follow = (await screen.findByRole('radiogroup', { name: suppression })).closest(
      '.question',
    );
    expect(follow?.className).toContain('question-under');
    expect(follow?.previousElementSibling).toBe(frying.closest('.question'));
  });

  it('opens a chapter at its top from the end of the one before', async () => {
    formServer(carriers);
    open('/policies/p1/questions');
    fireEvent.click(await screen.findByRole('button', { name: 'Next: Property' }));
    const heading = screen.getByRole('heading', { level: 2, name: 'Property' });
    expect(document.activeElement).toBe(heading);
    expect(chapter('Property').getAttribute('aria-current')).toBe('step');
    fireEvent.click(button('Back'));
    expect(screen.getByRole('heading', { level: 2, name: 'The business' })).toBeTruthy();
  });

  it('shows what a carrier still needs, marks it, and goes there', async () => {
    formServer(carriers);
    open('/policies/p1/questions');
    const card = await screen.findByRole('button', { name: /^Ferrowick Needs \d+ more$/ });
    fireEvent.click(card);
    expect(card.getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByText(/It is a fictional carrier/)).toBeTruthy();
    const marked = () =>
      [...document.querySelectorAll('.question-marked')].map((question) => question.id);
    expect(marked()).toEqual(['rents_premises', 'business_type', 'years_trading', 'annual_sales']);
    expect(document.querySelector('.carrier-answer')?.textContent).toContain('Bakery');

    fireEvent.click(button(employees));
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: employees }));
    expect(marked()).toEqual([]);

    fireEvent.click(card);
    fireEvent.keyDown(card, { key: 'Escape' });
    expect(card.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(card);
  });

  it('ignores the rest of a double click after the form turned', async () => {
    formServer(carriers);
    open('/policies/p1/questions');
    const press = (name: string, detail: number) =>
      fireEvent.click(screen.getByRole('button', { name }), { detail });
    await screen.findByRole('heading', { level: 1 });
    press('Next: Property', 1);
    press('Next: Food and kitchen', 2);
    const heading = (name: string) => screen.queryByRole('heading', { level: 2, name });
    expect(heading('Property')).toBeTruthy();
    const yes = within(screen.getByRole('radiogroup', { name: /below ground/ })).getByRole(
      'radio',
      {
        name: 'Yes',
      },
    );
    await pause(420);
    fireEvent.click(yes, { detail: 2 }); // a slow double click is still one
    expect((yes as HTMLInputElement).checked).toBe(false);
    fireEvent.click(yes, { detail: 1 });
    expect((yes as HTMLInputElement).checked).toBe(true);
    press('Next: Food and kitchen', 0); // a key
    expect(heading('Food and kitchen')).toBeTruthy();
    press('Next: People and driving', 1); // a second finger, at once
    expect(heading('People and driving')).toBeNull();
  });

  it('keeps a pressed list while the mouse passes other carriers', async () => {
    formServer(carriers);
    open('/policies/p1/questions');
    const card = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name} `) });
    const passOver = async (name: string, pointerType = 'mouse') => {
      const item = card(name).closest('li') as HTMLElement;
      fireEvent.pointerEnter(item, { pointerType });
      fireEvent.pointerEnter(card(name), { pointerType });
      fireEvent.mouseEnter(card(name));
      await pause(200);
    };
    const shown = () => document.querySelector('.carrier-list')?.textContent ?? '';
    await screen.findByRole('heading', { level: 1 });

    await passOver('Ferrowick', 'touch');
    expect(shown(), 'a finger only presses').toBe('');
    await passOver('Northgale');
    expect(shown()).toContain('What Northgale asks.');
    fireEvent.click(card('Ferrowick'));
    expect(document.activeElement).toBe(card('Ferrowick'));
    await passOver('Brindlemoor');
    expect(card('Ferrowick').getAttribute('aria-expanded')).toBe('true');
    expect(card('Brindlemoor').closest('li')?.querySelector('.carrier-list')).toBeNull();
  });

  it('follows a link to another question each time, also when only the hash changes', async () => {
    formServer(carriers);
    const router = open('/policies/p1/questions');
    await screen.findByRole('heading', { level: 1 });
    for (const [id, text] of [
      ['employees', employees],
      ['contents_value', shared.contents_value.text],
      ['employees', employees],
    ]) {
      await act(() => router.navigate(`#${id}`));
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: text ?? '' }));
    }
  });

  it('names the carriers that have all answers, and those that wait for one', async () => {
    const answers = { ...juniperStreetBakery.answers } as SubmissionView['answers'];
    const { view } = formServer(carriers, {}, answers);
    const only = view().questions.find(({ neededBy }) => neededBy.length === 1);
    const { [only?.id ?? '']: _, ...rest } = answers;
    formServer(carriers, {}, rest);
    open('/policies/p1/questions');
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(button('See the quotes'));
    const message = (await screen.findByText(/^1 question without an answer/)).closest('p');
    const name = carriers.find(({ id }) => id === only?.neededBy[0])?.name ?? '';
    expect(message?.textContent).toMatch(/ and \w+ have all answers\./);
    expect(message?.textContent).toContain(
      `${name} still needs answers and cannot give a quote yet.`,
    );
  });

  it('announces no example question as open that the example answers', async () => {
    const answers = juniperStreetBakery.answers as SubmissionView['answers'];
    const example = { answers, currentPremiumCents: 3_476_00 };
    formServer(carriers, { example }, {});
    open('/policies/p1/questions');
    fireEvent.click(await screen.findByRole('button', { name: 'Use example answers' }));
    await screen.findAllByRole('button', { name: /✓ All answered$/ });
    await screen.findByText('Saved');
    expect(screen.getByText(/The example answers are filled in/).textContent).toBe(
      'The example answers are filled in.',
    );
  });

  it('offers no amount of the policy that the field would refuse', async () => {
    const { view } = formServer(carriers);
    const value = money(2_000_000_000);
    const questions = view().questions.map((question) =>
      question.id === 'contents_value'
        ? { ...question, hint: { itemId: 'contents' as const, value, isSameAmount: true } }
        : question,
    );
    formServer(carriers, { questions });
    open('/policies/p1/questions#contents_value');
    const field = await screen.findByRole<HTMLInputElement>('textbox', {
      name: shared.contents_value.text,
    });
    expect(field.maxLength).toBe(30);
    expect(screen.getByText('$2,000,000,000')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Same as the policy/ })).toBeNull();
  });

  it('says that everything is answered, and not that the carrier will quote', async () => {
    formServer(carriers, {}, juniperStreetBakery.answers as SubmissionView['answers']);
    open('/policies/p1/questions');
    expect(await screen.findAllByRole('button', { name: /✓ All answered$/ })).toHaveLength(3);
    expect(chapter('What the client has now').textContent).toContain('Optional');
  });

  it('shows the page for an ended demo when an answer comes too late', async () => {
    formServer(carriers);
    open('/policies/p1/questions#deep_frying');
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
    expect(dogwood).toContain('Spoilage Reduced$50,000 →today, in this quote $10,000');
    expect(dogwood).toContain('Matters a lot for this business. Restore for $185 a year.');
    expect(dogwood).toContain('Also worse or unclearWater backup Lost');
    expect(dogwood).toContain('2 items to resolve');
    // An open item that nobody can judge is not called a loss.
    expect(screen.queryByText('Not known')).toBeNull();
    expect(document.body.textContent).not.toMatch(
      /fully covered|same cover|apples to apples|best|cheapest|recommended/i,
    );
  });
});

describe('the quotes without a price', () => {
  it.each([
    ['incomplete', 'No quotes yet: some answers are missing'],
    ['declined', 'No carrier gives a quote'],
  ])('say what stands in the way: %s', async (status, title) => {
    const quotes = quotesView.quotes.filter(({ result }) => result.status === status);
    fetchMock.mockResolvedValue(Response.json({ ...quotesView, quotes }));
    open('/policies/p1/quotes');
    await screen.findByRole('heading', { level: 1, name: title });
  });
});

describe('a review', () => {
  const notOffered = { offered: false, reason: 'Dogwood does not offer this.' } as const;
  const itemOf = (item: Finding, more: Partial<ReviewItem> = {}): ReviewItem => ({
    finding: item,
    canSupply: false,
    isSupplied: false,
    suppliedBefore: null,
    acceptedBecause: null,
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
  const because = 'There is no basement here.';
  const openItem = (itemId: ItemId) => ({ rule: 'loss_not_resolved', itemId }) as const;

  const reviewOf = (
    items: ReviewItem[],
    blocks: Extract<ReviewView['result'], { status: 'quoted' }>['blocks'],
    more: object = {},
  ): ReviewView => ({
    ...ref,
    currentPremiumCents: 3_476_00,
    carrier: { id: 'd', name: 'Dogwood' },
    returned: null,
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
  /** Everything but reading, which the steps in the bar do as well. */
  const changes = () => fetchMock.mock.calls.filter(([, init]) => init?.method).length;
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
    expect(card('Property deductible').getByText('Higher deductible')).toBeTruthy();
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
      '/api/v1/policies/p1/reviews/d/endorsements/spoilage_50k?revision=18',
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

  it('sends the reason with the revision that the agent saw', async () => {
    const ready = reviewOf([itemOf(water, { restore: notOffered, acceptedBecause: because })], []);
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    const reason = screen.getByRole('textbox', { name: 'Why is this acceptable for the client?' });
    expect(document.activeElement).toBe(reason);
    fireEvent.click(button('Ask the client to accept'));
    expect(screen.getByText('Enter a reason.')).toBeTruthy();
    fireEvent.change(reason, { target: { value: '…………………………' } });
    expect(screen.getByText('Enter a reason.')).toBeTruthy();
    fireEvent.change(reason, { target: { value: 'Fine  ' } });
    expect(screen.getByText('Say a little more: at least 6 more characters.')).toBeTruthy();
    fireEvent.click(button('Ask the client to accept'));
    expect(changes()).toBe(0);

    fetchMock.mockResolvedValueOnce(Response.json(ready));
    fireEvent.change(reason, { target: { value: because } });
    fireEvent.click(button('Ask the client to accept'));
    await screen.findByText('Ready for the client to review and sign');
    expect(lastCall()).toEqual([
      'PUT',
      '/api/v1/policies/p1/reviews/d/acceptances/water_backup?revision=18',
      { reason: because },
    ]);
    expect(document.activeElement?.id).toBe('ready');
    expect(screen.getByText('The client has to accept 1 change in writing:')).toBeTruthy();
    expect(button('Withdraw: Water backup')).toBeTruthy();
  });

  it('says that values changed, and loads the new ones', async () => {
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: because } });
    const changed = { ...water, current: money(40_000) };
    const newer = {
      ...reviewOf([itemOf(changed, { restore: notOffered })], [openItem('water_backup')]),
      revision: 25,
    };
    fetchMock.mockResolvedValueOnce(changedElsewhere()).mockResolvedValueOnce(Response.json(newer));
    fireEvent.click(button('Ask the client to accept'));
    await screen.findByText(/^Not saved, because something about this client was changed/);
    expect(card('Water backup').getByText('$40,000')).toBeTruthy();
    expect(screen.getByText(/^Before: \$25,000 today/)).toBeTruthy();
    expect(screen.getByText(/^Now: \$40,000 today/)).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe(because);

    // Enter or a quick second press cannot save the reason against the new amounts.
    const calls = fetchMock.mock.calls.length;
    expect(screen.queryByRole('button', { name: 'Ask the client to accept' })).toBeNull();
    fireEvent.submit(screen.getByRole('textbox').closest('form') as HTMLFormElement);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    // A real click: jsdom then submits the form as a browser does, if the button has become one that does.
    const use = button('Use my reason for this');
    act(() => {
      use.click();
    });
    expect(use.isConnected, 'it did not become the button that submits').toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    fetchMock.mockResolvedValueOnce(Response.json(newer));
    fireEvent.click(button('Ask the client to accept'));
    await waitFor(() => {
      expect(lastCall()[1]).toContain('acceptances/water_backup?revision=25');
    });
  });

  it('notices new amounts under a half-written reason when the window is used again', async () => {
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: because } });
    const changed = { ...water, current: money(40_000) };
    const newer = reviewOf([itemOf(changed, { restore: notOffered })], [openItem('water_backup')]);
    fetchMock.mockResolvedValueOnce(Response.json({ ...newer, revision: 19 }));
    fireEvent(window, new Event('visibilitychange'));
    await screen.findByText('This changed while you were writing.');
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe(because);
  });

  it('keeps a half-written reason when another window accepted the item', async () => {
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: because } });
    const accepted = itemOf(water, { restore: notOffered, acceptedBecause: 'Another reason.' });
    fetchMock.mockResolvedValueOnce(Response.json({ ...reviewOf([accepted], []), revision: 19 }));
    fireEvent(window, new Event('visibilitychange'));
    await screen.findByText(/Accepted with the reason “Another reason\.”/);
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe(because);
  });

  it('has the policy page load again after a decision', async () => {
    const client = new QueryClient();
    const { policyId: id, revision, title, expiresAt, sent } = ref;
    client.setQueryData(['policy', id], {
      id,
      revision,
      title,
      expiresAt,
      sent,
      state: 'failed',
      pages: ['The old copy'],
    });
    fetchMock.mockResolvedValueOnce(Response.json(start));
    const router = open('/policies/p1/quotes/d', client);
    await screen.findByRole('heading', { level: 1, name: 'Dogwood’s quote' });
    fetchMock.mockResolvedValueOnce(Response.json({ ...start, revision: 19 }));
    fireEvent.click(button('Add: Spoilage increased to $50,000'));
    await screen.findByText(/^Endorsement added\./);
    heldBack(() => Response.json({}));
    await act(() => router.navigate('/policies/p1'));
    expect(screen.queryByText('The old copy')).toBeNull();
  });

  it('says what happened when the item is no longer a difference', async () => {
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: because } });
    fetchMock
      .mockResolvedValueOnce(changedElsewhere())
      .mockResolvedValueOnce(Response.json({ ...reviewOf([itemOf(contents)], []), revision: 20 }));
    fireEvent.click(button('Ask the client to accept'));
    await screen.findByText(/^Not saved, because/);
    expect(screen.queryByRole('heading', { level: 3, name: 'Water backup' })).toBeNull();
  });

  it('loads what is stored when no reply came', async () => {
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: because } });
    const saved = reviewOf([itemOf(water, { restore: notOffered, acceptedBecause: because })], []);
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(Response.json({ ...saved, revision: 19 }));
    fireEvent.click(button('Ask the client to accept'));
    await screen.findByText(/^The connection was lost/);
    expect(button('Withdraw: Water backup')).toBeTruthy();
  });

  it('drops a reload that started before a decision', async () => {
    await openReview(reviewOf([lost], [openItem('water_backup')]));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: because } });
    const finishOld = heldBack(() => Response.json(reviewOf([lost], [openItem('water_backup')])));
    fireEvent(window, new Event('visibilitychange'));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    const ready = reviewOf([itemOf(water, { restore: notOffered, acceptedBecause: because })], []);
    fetchMock.mockResolvedValueOnce(Response.json({ ...ready, revision: 19 }));
    fireEvent.click(button('Ask the client to accept'));
    await screen.findByText('Ready for the client to review and sign');
    finishOld();
    await pause(50);
    expect(screen.getByText('Ready for the client to review and sign')).toBeTruthy();
  });

  it('waits for an answer that is still being saved', async () => {
    const { save } = formServer(carriers);
    const router = open('/policies/p1/questions#deep_frying');
    await screen.findByRole('radiogroup', { name: 'Is food deep-fried on site?' });
    const finish = heldBack(save);
    answerYes('Is food deep-fried on site?');
    await act(() => router.navigate('/policies/p1/quotes/d'));
    await pause(50);
    const asked = () => fetchMock.mock.calls.some(([url]) => (url as string).includes('/reviews/'));
    expect(asked()).toBe(false);
    finish();
    await waitFor(() => {
      expect(asked()).toBe(true);
    });
  });

  it('never calls a worse deductible or waiting period "less"', async () => {
    const options = (matchesCurrent: boolean) => ({
      offered: true as const,
      options: [
        {
          endorsementId: 'e',
          label: 'Another one',
          matchesCurrent,
          makesWorse: [],
          changeCents: 90_00,
          premiumCents: 2_666_00,
        },
      ],
    });
    const wait = finding(
      'business_income_waiting_period',
      'reduced',
      { status: 'stated', value: 24 },
      { status: 'stated', value: 72 },
    );
    await openReview(
      reviewOf(
        [
          itemOf(deductible, { restore: options(true) }),
          itemOf(wait, { restore: options(false) }),
          itemOf(spoilage, { restore: options(false) }),
        ],
        [openItem('property_deductible')],
      ),
    );
    expect(card('Property deductible').getByText(/No higher than today\./)).toBeTruthy();
    expect(card('Property deductible').getByText('Or keep it as quoted')).toBeTruthy();
    cleanup();
    await openReview(
      reviewOf(
        [
          itemOf(wait, { restore: options(false) }),
          itemOf(spoilage, { restore: options(false) }),
          itemOf(water, { restore: options(true) }),
        ],
        [
          openItem('business_income_waiting_period'),
          openItem('spoilage'),
          openItem('water_backup'),
        ],
      ),
    );
    const period = card('Business income waiting period');
    expect(period.getByText('Longer wait')).toBeTruthy();
    expect(period.getByText(/Still longer than today, so it would stay open\./)).toBeTruthy();
    expect(card('Spoilage').getByText(/Still less than today/)).toBeTruthy();
    expect(card('Water backup').getByText(/At least as much as today\./)).toBeTruthy();
    expect(card('Water backup').getByText('Or go without it')).toBeTruthy();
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
      '/api/v1/policies/p1/reviews/d/supplied/hired_non_owned_auto?revision=18',
      money(1_000_000),
    ]);
    expect(button('Remove value: Hired and non-owned auto')).toBeTruthy();
  });

  it('offers a value again that was supplied for other answers', async () => {
    const block = { rule: 'value_unclear', itemId: 'hired_non_owned_auto' } as const;
    const before = itemOf(auto, { canSupply: true, suppliedBefore: money(1_000_000) });
    await openReview(reviewOf([before], [block]));
    expect(screen.getByText('You entered $1,000,000 for other answers.')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('1,000,000');
    expect(card('Hired and non-owned auto').getByText('Not stated')).toBeTruthy();
  });

  it('has a way out when the current policy is silent', async () => {
    const unknown = { ...spoilage, result: 'unclear', current: { status: 'unknown' } } as const;
    await openReview(reviewOf([itemOf(unknown)], [openItem('spoilage')]));
    const silent = card('Spoilage');
    expect(silent.getByText('Unclear')).toBeTruthy();
    expect(silent.getByText('The current policy does not say')).toBeTruthy();
    expect(screen.getByText(/is not known today/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'enter it on the policy' }).getAttribute('href')).toBe(
      '/policies/p1#spoilage',
    );
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(button('Ask the client to accept this: Spoilage'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: because } });
    fetchMock.mockResolvedValueOnce(
      Response.json(reviewOf([itemOf(unknown, { acceptedBecause: because })], [])),
    );
    fireEvent.click(button('Ask the client to accept'));
    await screen.findByText('Ready for the client to review and sign');
    expect(silent.getByText('Unclear'), 'it is never called the same').toBeTruthy();
  });

  it('does not offer "Does not apply" for a term whose coverage the quote has', async () => {
    const term = finding('spoilage_deductible', 'unclear', money(500), { status: 'unknown' });
    const block = { rule: 'value_unclear', itemId: 'spoilage_deductible' } as const;
    await openReview(reviewOf([itemOf(term, { canSupply: true }), itemOf(spoilage)], [block]));
    expect(card('Spoilage deductible').getAllByRole('radio')).toHaveLength(1);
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

  it('takes one decision at a time, because each is about what the page shows', async () => {
    await openReview();
    const after = { ...start, result: { ...start.result, premiumCents: 2_000_00 } } as ReviewView;
    const finish = heldBack(() => Response.json({ ...after, revision: 19 }));
    fireEvent.click(button('Ask the client to accept this: Water backup'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: because } });
    fireEvent.click(button('Add: Spoilage increased to $50,000'));
    await pause(20);
    fireEvent.submit(screen.getByRole('textbox').closest('form') as HTMLFormElement);
    await pause(20);
    expect(changes(), 'the second is not sent').toBe(1);
    finish();
    await waitFor(() => {
      expect(screen.getAllByText('$2,000')).toHaveLength(2);
    });
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe(because);
  });
});
