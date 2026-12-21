import type { FormQuestion, SubmissionView } from '@parity/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useBeforeUnload, useBlocker, useLocation, useNavigate } from 'react-router';

import { getSubmission, saveSubmission, sessionEnded } from '../api';
import { Note } from '../Note';
import { PageTitle } from '../PageTitle';
import { useOneAtATime } from '../useOneAtATime';
import { CarrierCards } from './CarrierCards';
import { Chapters } from './Chapters';
import { chaptersOf } from './chapters';
import { Button } from './controls';
import { DraftSaver } from './drafts';
import type { SaveState } from './drafts';
import { ExampleAnswers } from './ExampleAnswers';
import {
  changeOf,
  EXAMPLE_NEWS,
  neededByText,
  PREMIUM,
  PREMIUM_CHAPTER,
  premiumQuestion,
  questionOf,
  replied,
  savedIn,
  stillNeededText,
  typedIn,
} from './form-state';
import type { FormState } from './form-state';
import { Lockable, LockedNote } from './Locked';
import { PreparedNote } from './PreparedNote';
import { answerText, isBlank, isInvalid, QuestionField, toAnswer, toEntry } from './QuestionField';
import type { Entry } from './QuestionField';
import { HeldAnswers, NotSaved } from './SaveProblems';
import { Steps } from './Steps';
import { useSlide } from './useSlide';
import { useTurnGuard } from './useTurnGuard';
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
  const { hash, key } = useLocation();
  // Following a link to another question on this page can leave the key as it is.
  const visit = `${key}${hash}`;
  const queryClient = useQueryClient();
  const [{ view, chapter, unseen, news, fromBefore, isReloaded }, setForm] = useState<FormState>({
    view: loaded,
    chapter: startOf(loaded, hash.slice(1)),
    unseen: new Set(),
    news: '',
    fromBefore: new Set(),
    isExample: false,
    isReloaded: false,
  });
  /**
   * What the agent entered on this page. The reply to a save never changes it, so no typed text is
   * lost.
   */
  const [entered, setEntered] = useState<Record<string, Entry>>({});
  const [save, setSave] = useState<SaveState>({ name: 'saved' });
  /** Where the focus goes once it is on the page. A question, or the heading of a chapter. */
  const [target, setTarget] = useState<{ id: string } | null>(hash ? { id: hash.slice(1) } : null);
  const [seenVisit, setSeenVisit] = useState(visit);
  const [shownCarrier, setShownCarrier] = useState<string>();
  const [showMissing, setShowMissing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const runOne = useOneAtATime();
  const layout = useRef<HTMLDivElement>(null);
  const onTurn = useTurnGuard(layout);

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
          const isKept = ([id, entry]: [string, Entry]) => {
            const question = questionOf(stored, id);
            return (
              (id === PREMIUM
                ? typed.currentPremiumCents !== undefined
                : typed.answers?.[id] !== undefined) ||
              (question !== undefined && isInvalid(question, entry))
            );
          };
          setEntered((before) => Object.fromEntries(Object.entries(before).filter(isKept)));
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

  function openChapter(chapterId: string) {
    setForm((before) => {
      const here = new Set(
        before.view.questions.filter((each) => each.chapter === chapterId).map(({ id }) => id),
      );
      return {
        ...before,
        chapter: chapterId,
        unseen: new Set([...before.unseen].filter((id) => !here.has(id))),
      };
    });
  }

  function goTo(id: string) {
    const question = questionOf(saver.view, id) ?? questionOf(view, id);
    if (question) openChapter(question.chapter);
    setTarget({ id });
  }

  // A link from a quote names the question that it still needs.
  if (visit !== seenVisit) {
    setSeenVisit(visit);
    if (hash) goTo(hash.slice(1));
  }

  useEffect(() => {
    if (target) focusOn(target.id);
  }, [target]);
  // After a plain link on this page, the browser takes the focus away again.
  useEffect(() => {
    const focusAgain = () => {
      focusOn(window.location.hash.slice(1));
    };
    window.addEventListener('hashchange', focusAgain);
    return () => {
      window.removeEventListener('hashchange', focusAgain);
    };
  }, []);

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
    if (first) goTo(first.id); // the buttons go away
  }

  function fillExample({ answers, currentPremiumCents }: NonNullable<SubmissionView['example']>) {
    setEntered({});
    setForm((before) => ({
      chapter: before.chapter,
      unseen: new Set(),
      view: {
        ...before.view,
        currentPremiumCents,
        answers: { ...before.view.answers, ...answers },
      },
      news: EXAMPLE_NEWS,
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
      goTo(wrong.id);
      return;
    }
    // The last answer may have brought new questions, which this render does not know yet.
    const first = chaptersOf(saver.view)
      .flatMap((each) => each.questions.map(({ question }) => question))
      .find(
        (question) =>
          question.id !== PREMIUM && toAnswer(question, entryOf(question)) === undefined,
      );
    if (!first || evenIfMissing) {
      await navigate(`/policies/${policyId}/quotes`);
      return;
    }
    setShowMissing(true);
    onTurn();
    goTo(first.id);
  }

  /** From the end of a chapter, so the agent has to start at the top of the next one. */
  function turnTo(chapterId: string) {
    onTurn();
    openChapter(chapterId);
    setTarget({ id: 'chapter' });
  }

  const { questions, carriers, example } = view;
  const chapters = chaptersOf(view);
  const place = Math.max(
    chapters.findIndex(({ id }) => id === chapter),
    0,
  );
  const current = chapters[place];
  const next = chapters[place + 1];
  const previous = chapters[place - 1];
  const shown = current?.questions ?? [];
  const main = useRef<HTMLDivElement>(null);
  useSlide(
    main,
    '.question, .form-end',
    current?.id ?? '',
    shown.map(({ question }) => question.id).join(),
  );
  const missing = withoutAnswer(questions);
  const asked = chapters.flatMap((each) =>
    each.questions.map(({ question }) => {
      const answer = toAnswer(question, entryOf(question));
      return { question, answer: answer === undefined ? undefined : answerText(question, answer) };
    }),
  );
  const answered = questions.length - missing.length;
  const hasAnswers =
    view.currentPremiumCents !== null ||
    Object.keys(view.answers).length > 0 ||
    Object.values(entered).some((entry) => !isBlank(entry));

  return (
    <>
      <title>{`Questions for ${view.title} | Parity`}</title>
      <Steps
        policyId={policyId}
        current="questions"
        sent={view.sent}
        needsAnswers={missing.length > 0}
      />
      <header className="page-head">
        <p className="case-name">{view.title}</p>
        <PageTitle className="page-title">
          One form for {plural(carriers.length, 'carrier')}
        </PageTitle>
        <p className="lede">
          Answer for the business. Your answers are saved as you go, and each carrier gets only the
          ones it asks for.
        </p>
        <PreparedNote policyId={policyId} prepared={view.prepared} isAnswers />
        <LockedNote policyId={policyId} sent={view.sent} />
      </header>

      <div className="form-start">
        <p className="section-note">
          <strong>
            {questions.length} questions instead of{' '}
            {questions.reduce((sum, { neededBy }) => sum + neededBy.length, 0)}.
          </strong>{' '}
          The carriers ask for many of the same facts. You enter each one once.
        </p>
        {example && view.sent === null && (
          <ExampleAnswers
            hasAnswers={hasAnswers}
            onUse={() => {
              fillExample(example);
            }}
          />
        )}
      </div>

      <div ref={layout} className="form-layout">
        <div className="form-top">
          <p className="form-progress">
            <span>
              <strong>{answered}</strong> of {questions.length} questions answered
            </span>
            <span className="save-state">
              {save.name === 'saved' && invalid.length > 0
                ? `${plural(invalid.length, 'answer')} not saved`
                : saveText[save.name]}
            </span>
          </p>
          <CarrierCards
            carriers={carriers}
            asked={asked}
            shown={shownCarrier}
            onShow={setShownCarrier}
            onGo={(id) => {
              onTurn();
              goTo(id);
            }}
          />
        </div>
        <p className="visually-hidden" role="status">
          {news}
        </p>
        <div role="status">
          {isReloaded && save.name !== 'held' && (
            <Note className="form-reloaded">
              This client was changed in another window. The form now shows the newest answers.
            </Note>
          )}
        </div>

        <Chapters
          chapters={chapters}
          current={current?.id ?? ''}
          open={new Set(withoutAnswer([...questions, premiumQuestion]).map(({ id }) => id))}
          unseen={unseen}
          onOpen={(id) => {
            onTurn();
            openChapter(id);
          }}
        />

        <div ref={main} className="form-main">
          <Lockable sent={view.sent}>
            <section aria-labelledby="chapter">
              <h2 id="chapter" tabIndex={-1}>
                {current?.title}
              </h2>
              {shown.map(({ question, isUnder }) => (
                <QuestionField
                  key={question.id}
                  question={question}
                  entry={entryOf(question)}
                  saved={saved(question)}
                  policyAmount={policyAmountFor(question, view)}
                  isUnder={isUnder}
                  isMarked={shownCarrier !== undefined && question.neededBy.includes(shownCarrier)}
                  isFromBefore={fromBefore.has(question.id)}
                  isMissing={showMissing && question.id !== PREMIUM}
                  onChange={(entry) => {
                    change(question, entry);
                  }}
                >
                  {question.id === PREMIUM ? (
                    <>
                      {view.printedPremiumCents !== null && (
                        <p>
                          Annual premium printed on the current policy:{' '}
                          <strong>{dollars(view.printedPremiumCents)}</strong>
                        </p>
                      )}
                      <p>Optional. Only shows how much each quote differs. No carrier sees it.</p>
                    </>
                  ) : (
                    <p>{neededByText(question, carriers)}</p>
                  )}
                </QuestionField>
              ))}
            </section>
          </Lockable>

          <section className="form-end" aria-label="Next step">
            {showMissing && missing.length > 0 && (
              <div className="card form-missing">
                <p>
                  <strong>{plural(missing.length, 'question')} without an answer.</strong>{' '}
                  {stillNeededText(missing, carriers)}
                </p>
                <Button onClick={() => void runOne(() => seeQuotes(true))}>
                  See the quotes without them
                </Button>
              </div>
            )}
            <div className="actions">
              {previous && (
                <Button
                  onClick={() => {
                    turnTo(previous.id);
                  }}
                >
                  Back
                </Button>
              )}
              {next && (
                <Button
                  variant={missing.length > 0 ? 'primary' : 'default'}
                  onClick={() => {
                    turnTo(next.id);
                  }}
                >
                  Next: {next.title}
                </Button>
              )}
              <Button
                variant={missing.length > 0 && next ? 'default' : 'primary'}
                loading={leaving}
                onClick={() => void runOne(() => seeQuotes())}
              >
                See the quotes
              </Button>
            </div>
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
                    if (invalid[0]) goTo(invalid[0].id);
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

/** The chapter of the question that a link names, or the first one that still needs an answer. */
function startOf(view: SubmissionView, linked: string): string {
  const question =
    questionOf(view, linked) ?? view.questions.find(({ id }) => view.answers[id] === undefined);
  return question?.chapter ?? view.chapters[0]?.id ?? PREMIUM_CHAPTER;
}

/** Only when the policy states the very amount that the question asks for. */
function policyAmountFor({ id, hint }: FormQuestion, view: SubmissionView): number | undefined {
  if (id === PREMIUM) return view.printedPremiumCents || undefined;
  if (!hint?.isSameAmount || hint.value.status !== 'stated') return undefined;
  return typeof hint.value.value === 'number' ? hint.value.value : undefined;
}

function focusOn(id: string) {
  const part = document.getElementById(id);
  part?.scrollIntoView({ block: id === 'chapter' ? 'start' : 'center' });
  (part?.querySelector('input') ?? part)?.focus({ preventScroll: true });
}
