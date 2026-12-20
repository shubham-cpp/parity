import type { FormQuestion, SubmissionView } from '@parity/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useBeforeUnload, useBlocker, useLocation, useNavigate } from 'react-router';
import { getSubmission, saveSubmission, sessionEnded } from '../api';
import { PageTitle } from '../PageTitle';
import { useOneAtATime } from '../useOneAtATime';
import { DraftSaver, type SaveState } from './drafts';
import { ExampleAnswers } from './ExampleAnswers';
import {
  changeOf,
  neededByText,
  PREMIUM,
  premiumQuestion,
  questionOf,
  replied,
  savedIn,
  typedIn,
  type FormState,
} from './form-state';
import { Lockable, LockedNote } from './Locked';
import { OneForm } from './OneForm';
import { PreparedNote } from './PreparedNote';
import { isBlank, isInvalid, QuestionField, toAnswer, toEntry, type Entry } from './QuestionField';
import { HeldAnswers, NotSaved } from './SaveProblems';
import { Steps } from './Steps';
import { useSlide } from './useSlide';
import { dollars, plural } from './wording';

/** How long the agent stops typing before the text is saved. */
const TYPING_PAUSE_MS = 500;

export function QuestionForm({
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
  const runOne = useOneAtATime();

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
  const main = useRef<HTMLDivElement>(null);
  useSlide(main, '.question, .form-today > h2, .form-end', questions.map(({ id }) => id).join());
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
        <PreparedNote policyId={policyId} prepared={view.prepared} isAnswers />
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

        <div ref={main} className="form-main">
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
                <Button onClick={() => void runOne(() => seeQuotes(true))}>
                  See the quotes without them
                </Button>
              </div>
            )}
            <Button
              type="primary"
              size="large"
              loading={leaving}
              onClick={() => void runOne(() => seeQuotes())}
            >
              See the quotes
            </Button>
          </section>

          {save.name === 'held' && (
            <HeldAnswers typed={save.typed} view={view} loaded={loaded} onSettle={settle} />
          )}
          {(save.name === 'failed' ||
            (blocker.state === 'blocked' && save.name === 'saved' && invalid.length > 0)) && (
            <NotSaved
              save={save}
              invalid={invalid}
              onRetry={() => void saver.flush()}
              {...(blocker.state === 'blocked' && {
                leaving: {
                  onLeave: () => {
                    blocker.proceed();
                  },
                  onStay: () => {
                    blocker.reset();
                    if (invalid[0]) focusQuestion(invalid[0].id);
                  },
                },
              })}
            />
          )}
        </div>
      </div>
    </>
  );
}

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
