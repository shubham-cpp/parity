import type { FormQuestion, SaveSubmission, SubmissionView } from '@parity/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from 'antd';
import { useEffect, useState } from 'react';
import {
  Link,
  useBeforeUnload,
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import { getSubmission, messageOf, saveSubmission, sessionEnded } from '../api';
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { DraftSaver, type SaveState } from './drafts';
import { useFocusReturn } from './focus-return';
import { LoadProblem } from './LoadProblem';
import { Lockable, LockedNote } from './Locked';
import { alwaysFresh } from './queries';
import {
  answerText,
  isBlank,
  isInvalid,
  QuestionField,
  toAnswer,
  toEntry,
  type Answer,
  type Entry,
} from './QuestionField';
import { Steps } from './Steps';
import { dollars, listOf, plural } from './wording';

/** How long the agent stops typing before the text is saved. */
const TYPING_PAUSE_MS = 500;

const PREMIUM = 'current_premium';
const premiumQuestion: FormQuestion = {
  id: PREMIUM,
  text: 'What does the client pay now for a year?',
  type: 'money',
  neededBy: [],
  hint: null,
};

export function QuestionsPage() {
  const { id = '' } = useParams();
  const submission = useQuery({
    queryKey: ['submission', id],
    queryFn: (context) => getSubmission(id, context),
    ...alwaysFresh,
    // From then on the form itself is the newest state.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  if (submission.error) return <LoadProblem what="form" policyId={id} query={submission} />;
  if (!submission.data) return <PageLoading />;
  return (
    <QuestionForm
      key={id}
      loaded={submission.data}
      onSessionEnded={() => void submission.refetch()}
    />
  );
}

interface FormState {
  /** The newest reply: the questions to show, and the saved answers. */
  view: SubmissionView;
  /** What changed in the questions, for screen readers. */
  news: string;
  /** Questions that went away and came back with the answer they had. */
  fromBefore: ReadonlySet<string>;
  /** Whether the view holds example answers that are not saved yet. */
  isExample: boolean;
  /** Says that the form changed without the agent, for example in another window. */
  isReloaded: boolean;
}

function QuestionForm({
  loaded,
  onSessionEnded,
}: {
  loaded: SubmissionView;
  onSessionEnded: () => void;
}) {
  const { policyId } = loaded;
  const navigate = useNavigate();
  const { hash } = useLocation();
  const queryClient = useQueryClient();
  const [{ view, news, fromBefore, isReloaded }, setForm] = useState<FormState>({
    view: loaded,
    news: '',
    fromBefore: new Set(),
    isExample: false,
    isReloaded: false,
  });
  /**
   * What the agent entered on this page. The reply to a save never changes it, so no typed text is lost.
   */
  const [entered, setEntered] = useState<Record<string, Entry>>({});
  const [save, setSave] = useState<SaveState>({ name: 'saved' });
  const [showMissing, setShowMissing] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const [saver] = useState(
    () =>
      new DraftSaver({
        loaded,
        send: (revision, changes) => saveSubmission(policyId, revision, changes),
        load: () => getSubmission(policyId),
        onReply: (reply) => {
          setForm((before) => ({ ...before, ...replied(before, reply), isExample: false }));
        },
        onReload: (stored, typed) => {
          setForm((before) => ({
            ...before,
            ...replied(before, stored),
            isExample: false,
            isReloaded: true,
          }));
          setEntered((before) => {
            const isKept = ([id, entry]: [string, Entry]) => {
              const question = questionOf(stored, id);
              return (
                (id === PREMIUM
                  ? typed.currentPremiumCents !== undefined
                  : typed.answers?.[id] !== undefined) ||
                (question !== undefined && isInvalid(question, entry))
              );
            };
            return Object.fromEntries(Object.entries(before).filter(isKept));
          });
        },
        onState: (state) => {
          setSave(state);
          // The policy page has to load the new revision.
          if (state.name === 'saved') queryClient.removeQueries({ queryKey: ['policy', policyId] });
          if (state.name === 'failed' && sessionEnded(state.error)) onSessionEnded();
        },
      }),
  );

  // Closing the page must not lose the last words.
  useEffect(() => {
    window.addEventListener('pagehide', saver.flushAtEnd);
    return () => {
      window.removeEventListener('pagehide', saver.flushAtEnd);
    };
  }, [saver]);

  // The message must not lie over the field that the agent is in.
  const isStopped = save.name === 'failed' || save.name === 'held';
  useEffect(() => {
    if (isStopped) document.activeElement?.scrollIntoView({ block: 'nearest' });
  }, [isStopped]);

  // A link from a quote names the question that it still needs.
  useEffect(() => {
    if (hash) focusQuestion(hash.slice(1));
  }, [hash]);

  const saved = (question: FormQuestion) => savedIn(view, question.id);
  const entryOf = (question: FormQuestion) =>
    question.id in entered ? entered[question.id] : toEntry(question, saved(question));
  const withoutAnswer = (questions: readonly FormQuestion[]) =>
    questions.filter((question) => toAnswer(question, entryOf(question)) === undefined);

  const invalid = [...view.questions, premiumQuestion].filter((question) =>
    isInvalid(question, entryOf(question)),
  );

  // Another page opens only when everything here is saved, so that no quote misses an answer, or when
  // the agent gives up what is not.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && (!saver.isSaved || invalid.length > 0),
  );
  useEffect(() => {
    if (blocker.state === 'blocked') void saver.flush();
  }, [blocker.state, saver]);
  const mayLeave = save.name === 'saved' && invalid.length === 0;
  useEffect(() => {
    if (blocker.state === 'blocked' && mayLeave) blocker.proceed();
  }, [blocker, mayLeave]);
  useBeforeUnload((event) => {
    if (isStopped || invalid.length > 0) event.preventDefault();
  });

  function change(question: FormQuestion, entry: Entry) {
    setEntered((before) => ({ ...before, [question.id]: entry }));
    setForm((before) => ({
      ...before,
      fromBefore: new Set([...before.fromBefore].filter((id) => id !== question.id)),
      isReloaded: false,
    }));
    // Text that is not an answer, such as "35k", leaves the saved answer as it is.
    const answer = isInvalid(question, entry) ? saved(question) : toAnswer(question, entry);
    saver.change(
      changeOf(question.id, answer ?? null),
      typeof entry === 'string' && isTyped(question) ? TYPING_PAUSE_MS : 0,
    );
  }

  function settle(keepTyped: boolean) {
    if (save.name !== 'held') return;
    const [first] = typedIn(save.typed);
    if (!keepTyped) {
      // Text that is no answer was never part of this choice.
      const ids = new Set(invalid.map(({ id }) => id));
      setEntered((before) =>
        Object.fromEntries(Object.entries(before).filter(([id]) => ids.has(id))),
      );
    }
    void saver.settle(keepTyped);
    if (first) focusQuestion(first.id); // the buttons go away
  }

  function fillExample({ answers, currentPremiumCents }: NonNullable<SubmissionView['example']>) {
    setEntered({});
    setForm(({ view }) => ({
      view: { ...view, currentPremiumCents, answers: { ...view.answers, ...answers } },
      news: 'The example answers are filled in.',
      fromBefore: new Set(),
      isExample: true,
      isReloaded: false,
    }));
    saver.change({ answers, currentPremiumCents });
  }

  async function seeQuotes(evenIfMissing = false) {
    setLeaving(true);
    const isSaved = await saver.flush();
    setLeaving(false);
    if (!isSaved) return;
    const [wrong] = invalid;
    if (wrong) {
      focusQuestion(wrong.id);
      return;
    }
    // The last answer may have brought new questions, which this render does not know yet.
    const [first] = withoutAnswer(saver.view.questions);
    if (!first || evenIfMissing) {
      await navigate(`/policies/${policyId}/quotes`);
      return;
    }
    setShowMissing(true);
    focusQuestion(first.id);
  }

  const { questions, carriers, example } = view;
  const missing = withoutAnswer(questions);
  const answered = questions.length - missing.length;
  const hasAnswers =
    view.currentPremiumCents !== null ||
    Object.keys(view.answers).length > 0 ||
    Object.values(entered).some((entry) => !isBlank(entry));

  return (
    <>
      <title>{`Questions for ${view.title} | Parity`}</title>
      <Steps policyId={policyId} current="questions" sent={view.sent} />
      <header className="page-head">
        <p className="case-name">{view.title}</p>
        <PageTitle className="page-title">
          One form for {plural(carriers.length, 'carrier')}
        </PageTitle>
        <p className="page-lede">
          Answer for the business. Your answers are saved as you go, and each carrier gets only the
          ones it asks for.
        </p>
        {view.prepared && (
          <p className="prepared">
            <strong>Prepared example.</strong> The values of the current policy were confirmed for
            this demo, so that you can start here.{' '}
            <Link to={`/policies/${policyId}`}>See the values</Link>
          </p>
        )}
        <LockedNote policyId={policyId} sent={view.sent} />
      </header>

      <div className="form-layout">
        <aside className="form-aside" aria-label="About this form">
          <OneForm carriers={carriers} questions={questions} />
          {example && view.sent === null && (
            <ExampleAnswers
              hasAnswers={hasAnswers}
              onUse={() => {
                fillExample(example);
              }}
            />
          )}
        </aside>

        <div className="form-main">
          <div className="progress form-progress">
            <p>
              <strong>{answered}</strong> of {questions.length} questions answered
              <span className="save-state">
                {save.name === 'saved' && invalid.length > 0
                  ? `${plural(invalid.length, 'answer')} not saved`
                  : saveText[save.name]}
              </span>
            </p>
            <progress max={questions.length} value={answered} aria-hidden />
          </div>
          <p className="visually-hidden" role="status">
            {news}
          </p>
          <div role="status">
            {isReloaded && save.name !== 'held' && (
              <p className="form-reloaded">
                This client was changed in another window. The form now shows the newest answers.
              </p>
            )}
          </div>

          <Lockable sent={view.sent}>
            <section aria-labelledby="business">
              <h2 id="business" className="section-title">
                About the business
              </h2>
              {questions.map((question) => (
                <QuestionField
                  key={question.id}
                  question={question}
                  entry={entryOf(question)}
                  saved={saved(question)}
                  isFromBefore={fromBefore.has(question.id)}
                  isMissing={showMissing}
                  onChange={(entry) => {
                    change(question, entry);
                  }}
                >
                  <p>{neededByText(question, carriers)}</p>
                </QuestionField>
              ))}
            </section>

            <section aria-labelledby="today" className="form-today">
              <h2 id="today" className="section-title">
                What the client has now
              </h2>
              <QuestionField
                question={premiumQuestion}
                entry={entryOf(premiumQuestion)}
                saved={saved(premiumQuestion)}
                isFromBefore={false}
                isMissing={false}
                onChange={(entry) => {
                  change(premiumQuestion, entry);
                }}
              >
                {view.printedPremiumCents !== null && (
                  <p>
                    Annual premium printed on the current policy:{' '}
                    <strong>{dollars(view.printedPremiumCents)}</strong>
                  </p>
                )}
                <p>Optional. Only shows how much each quote differs. No carrier sees it.</p>
              </QuestionField>
            </section>
          </Lockable>

          <section className="form-end" aria-label="Next step">
            {showMissing && missing.length > 0 && (
              <div className="form-missing">
                <p>
                  <strong>{plural(missing.length, 'question')} without an answer.</strong> A carrier
                  that needs one cannot give a quote yet. The others can.
                </p>
                <Button onClick={() => void seeQuotes(true)}>See the quotes without them</Button>
              </div>
            )}
            <Button type="primary" size="large" loading={leaving} onClick={() => void seeQuotes()}>
              See the quotes
            </Button>
          </section>

          {save.name === 'held' && (
            <div className="save-failed" role="alert">
              <p>
                <strong>Changed in another window.</strong> What you entered here is not saved.
                Which answers are right?
              </p>
              <ul>
                {typedIn(save.typed).map(({ id, answer }) => {
                  const question = questionOf(view, id) ?? questionOf(loaded, id);
                  return (
                    question && (
                      <li key={id}>
                        {question.text} You entered: <strong>{answerText(question, answer)}</strong>
                        . Saved now: <strong>{answerText(question, saved(question))}</strong>.
                      </li>
                    )
                  );
                })}
              </ul>
              <div className="item-actions">
                <Button
                  onClick={() => {
                    settle(true);
                  }}
                >
                  Save what I entered
                </Button>
                <Button
                  onClick={() => {
                    settle(false);
                  }}
                >
                  Use the saved answers
                </Button>
              </div>
            </div>
          )}
          {(save.name === 'failed' || (blocker.state === 'blocked' && mustStay(save, invalid))) && (
            <div className="save-failed" role="alert">
              <p>
                <strong>Not saved.</strong>{' '}
                {save.name === 'failed'
                  ? messageOf(save.error)
                  : `Correct this first: ${invalid.map(({ text }) => text).join(' ')}`}
              </p>
              <div className="item-actions">
                {save.name === 'failed' && (
                  <Button onClick={() => void saver.flush()}>Try again</Button>
                )}
                {blocker.state === 'blocked' && (
                  <>
                    <Button
                      onClick={() => {
                        blocker.proceed();
                      }}
                    >
                      Leave without saving
                    </Button>
                    <Button
                      onClick={() => {
                        blocker.reset();
                        if (invalid[0]) focusQuestion(invalid[0].id);
                      }}
                    >
                      Stay here
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const mustStay = (save: SaveState, invalid: readonly FormQuestion[]) =>
  save.name === 'saved' && invalid.length > 0;

/** Asks first when there are answers that would be replaced. */
function ExampleAnswers({ hasAnswers, onUse }: { hasAnswers: boolean; onUse: () => void }) {
  const [isAsking, setIsAsking] = useState(false);
  const opener = useFocusReturn(isAsking);
  return (
    <div className="origin">
      <strong>Example data</strong>
      <p>
        This business is made up, so nobody can look its answers up. You can fill the form with
        made-up ones. They replace what is in the form.
      </p>
      {isAsking ? (
        <div className="item-actions" role="group" aria-label="Replace your answers?">
          <Button
            autoFocus
            onClick={() => {
              setIsAsking(false);
              onUse();
            }}
          >
            Replace my answers
          </Button>
          <Button
            onClick={() => {
              setIsAsking(false);
            }}
          >
            Keep my answers
          </Button>
        </div>
      ) : (
        <Button
          ref={opener}
          onClick={() => {
            if (hasAnswers) setIsAsking(true);
            else onUse();
          }}
        >
          Use example answers
        </Button>
      )}
    </div>
  );
}

const savedIn = (view: SubmissionView, id: string): Answer | undefined =>
  id === PREMIUM ? (view.currentPremiumCents ?? undefined) : view.answers[id];

const questionOf = (view: SubmissionView, id: string) =>
  id === PREMIUM ? premiumQuestion : view.questions.find((question) => question.id === id);

/** Nobody pays nothing for a policy, so 0 is the same as no answer there. */
const changeOf = (id: string, answer: Answer | null): SaveSubmission =>
  id === PREMIUM ? { currentPremiumCents: Number(answer) || null } : { answers: { [id]: answer } };

const typedIn = ({ answers = {}, currentPremiumCents }: SaveSubmission) => [
  ...Object.entries(answers).map(([id, answer]) => ({ id, answer })),
  ...(currentPremiumCents === undefined ? [] : [{ id: PREMIUM, answer: currentPremiumCents }]),
];

const saveText: Record<SaveState['name'], string> = {
  saved: 'Saved',
  saving: 'Saving…',
  failed: 'Not saved',
  held: 'Not saved',
};

const isTyped = ({ type }: FormQuestion) => type === 'money' || type === 'count';

function focusQuestion(id: string) {
  const question = document.getElementById(id);
  question?.scrollIntoView({ block: 'center' });
  question?.querySelector('input')?.focus({ preventScroll: true });
}

/** The questions that came or went, because they can be far from the answer that caused it. */
function replied({ view, fromBefore, isExample }: FormState, reply: SubmissionView) {
  const isNotIn = (other: SubmissionView) => (question: FormQuestion) =>
    !other.questions.some(({ id }) => id === question.id);
  const added = reply.questions.filter(isNotIn(view));
  const removed = view.questions.filter(isNotIn(reply));
  const back = added.filter(({ id }) => !isExample && id in view.answers && id in reply.answers);
  const news = [
    added.length > 0 &&
      `${plural(added.length, 'new question')}: ${added.map(({ text }) => text).join(' ')}`,
    back.length > 0 &&
      `${plural(back.length, 'question')} still ${back.length === 1 ? 'has' : 'have'} your answer from before.`,
    removed.length > 0 && `${plural(removed.length, 'question')} no longer needed.`,
  ];
  return {
    view: reply,
    news: news.filter(Boolean).join(' '),
    fromBefore: new Set([...fromBefore, ...back.map(({ id }) => id)]),
  };
}

type Carriers = SubmissionView['carriers'];

function neededByText({ neededBy }: FormQuestion, carriers: Carriers): string {
  if (neededBy.length === carriers.length) return `Asked by all ${carriers.length} carriers`;
  const names = carriers.filter(({ id }) => neededBy.includes(id)).map(({ name }) => name);
  return `Asked by ${listOf(names)}`;
}

/** Why there is one form: the carriers' own forms end to end, above this shorter one. */
function OneForm({
  carriers,
  questions,
}: {
  carriers: Carriers;
  questions: readonly FormQuestion[];
}) {
  const forms = carriers.map(({ id, name }) => ({
    id,
    name,
    count: questions.filter(({ neededBy }) => neededBy.includes(id)).length,
  }));
  const total = forms.reduce((sum, { count }) => sum + count, 0);
  return (
    <figure className="one-form">
      <figcaption>
        <strong>
          {questions.length} questions instead of {total}
        </strong>
        <p>The carriers ask for many of the same facts. You enter each one once.</p>
      </figcaption>
      <div className="one-form-bar" aria-hidden>
        {forms.map(({ id, count }) => (
          <span key={id} className="one-form-part" style={{ flexGrow: count }} />
        ))}
      </div>
      <ul className="one-form-names">
        {forms.map(({ id, name, count }) => (
          <li key={id}>
            {name} {count}
          </li>
        ))}
      </ul>
      <div
        className="one-form-bar one-form-ours"
        style={{ width: `${(questions.length / Math.max(total, 1)) * 100}%` }}
        aria-hidden
      >
        <span className="one-form-part" style={{ flexGrow: 1 }} />
      </div>
      <p className="one-form-names">This form {questions.length}</p>
    </figure>
  );
}
