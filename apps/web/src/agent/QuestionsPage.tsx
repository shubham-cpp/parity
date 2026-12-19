import type { FormQuestion, SaveSubmission, SubmissionView } from '@parity/contracts';
import { useQuery } from '@tanstack/react-query';
import { App, Button } from 'antd';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { getSubmission, messageOf, saveSubmission, sessionEnded } from '../api';
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { allSaved, DraftSaver, type SaveState } from './drafts';
import { LoadProblem } from './LoadProblem';
import { alwaysFresh } from './queries';
import { QuestionField, toAnswer, toEntry, type Entry } from './QuestionField';
import { Steps } from './Steps';
import { listOf, plural } from './wording';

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
    queryFn: async (context) => {
      await allSaved();
      return getSubmission(id, context);
    },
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
  const { message } = App.useApp();
  const [{ view, news }, setForm] = useState<FormState>({ view: loaded, news: '' });
  /** What the agent entered on this page. A reply never changes it, so no typed text is lost. */
  const [entered, setEntered] = useState<Record<string, Entry>>({});
  const [save, setSave] = useState<{ state: SaveState; error?: unknown }>({ state: 'saved' });
  const [showMissing, setShowMissing] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const [saver] = useState(
    () =>
      new DraftSaver({
        send: (changes) => saveSubmission(policyId, changes),
        onReply: (reply) => {
          setForm((before) => ({ view: reply, news: newsOf(before.view, reply) }));
        },
        onState: (state, error) => {
          setSave({ state, error });
          if (sessionEnded(error)) onSessionEnded();
        },
      }),
  );

  // Leaving the page must not lose the last words.
  useEffect(() => {
    const saveNow = () => void saver.flush();
    window.addEventListener('pagehide', saveNow);
    return () => {
      window.removeEventListener('pagehide', saveNow);
      void saver.flush().then((saved) => {
        if (!saved) void message.error('Your last answers could not be saved.');
      });
    };
  }, [saver, message]);

  // A link from a quote names the question that it still needs.
  useEffect(() => {
    if (hash) focusQuestion(hash.slice(1));
  }, [hash]);

  const saved = (question: FormQuestion) =>
    question.id === PREMIUM ? (view.currentPremiumCents ?? undefined) : view.answers[question.id];
  const entryOf = (question: FormQuestion) =>
    question.id in entered ? entered[question.id] : toEntry(question, saved(question));
  const withoutAnswer = (questions: readonly FormQuestion[]) =>
    questions.filter((question) => toAnswer(question, entryOf(question)) === undefined);

  function change(question: FormQuestion, entry: Entry) {
    setEntered((before) => ({ ...before, [question.id]: entry }));
    const answer = toAnswer(question, entry) ?? null;
    const changes: SaveSubmission =
      question.id === PREMIUM
        ? // Nobody pays nothing, so 0 is the same as no answer.
          { currentPremiumCents: Number(answer) || null }
        : { answers: { [question.id]: answer } };
    saver.change(changes, typeof entry === 'string' && isTyped(question) ? TYPING_PAUSE_MS : 0);
  }

  function fillExample({ answers, currentPremiumCents }: NonNullable<SubmissionView['example']>) {
    setEntered({});
    setForm(({ view }) => ({
      view: { ...view, currentPremiumCents, answers: { ...view.answers, ...answers } },
      news: 'The example answers are filled in.',
    }));
    saver.change({ answers, currentPremiumCents });
  }

  async function seeQuotes(evenIfMissing = false) {
    setLeaving(true);
    const isSaved = await saver.flush();
    setLeaving(false);
    if (!isSaved) return;
    // The last answer may have brought new questions, which this render does not know yet.
    const [first] = withoutAnswer((saver.reply ?? view).questions);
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

  return (
    <>
      <title>{`Questions for ${view.title} | Parity`}</title>
      <Steps policyId={policyId} current="questions" />
      <header className="page-head">
        <p className="case-name">{view.title}</p>
        <PageTitle className="page-title">
          One form for {plural(carriers.length, 'carrier')}
        </PageTitle>
        <p className="page-lede">
          Answer for the business. Your answers are saved as you go, and each carrier gets only the
          ones it asks for.
        </p>
      </header>

      <div className="form-layout">
        <aside className="form-aside" aria-label="About this form">
          <OneForm carriers={carriers} questions={questions} />
          {example && (
            <div className="origin">
              <strong>Example data</strong>
              <p>
                This business is made up, so nobody can look its answers up. You can fill the form
                with made-up ones. They replace what is in the form.
              </p>
              <Button
                onClick={() => {
                  fillExample(example);
                }}
              >
                Use example answers
              </Button>
            </div>
          )}
        </aside>

        <div className="form-main">
          <div className="progress form-progress">
            <p>
              <strong>{answered}</strong> of {questions.length} questions answered
              <span className="save-state">{saveText[save.state]}</span>
            </p>
            <progress max={questions.length} value={answered} aria-hidden />
          </div>
          <p className="visually-hidden" role="status">
            {news}
          </p>

          <section aria-labelledby="business">
            <h2 id="business" className="section-title">
              About the business
            </h2>
            {questions.map((question) => (
              <QuestionField
                key={question.id}
                question={question}
                entry={entryOf(question)}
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
              isMissing={false}
              onChange={(entry) => {
                change(premiumQuestion, entry);
              }}
            >
              <p>Optional. Only shows how much each quote differs. No carrier sees it.</p>
            </QuestionField>
          </section>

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

          {save.state === 'failed' && (
            <div className="save-failed" role="alert">
              <p>
                <strong>Not saved.</strong> {messageOf(save.error)}
              </p>
              <Button onClick={() => void saver.flush()}>Try again</Button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const saveText: Record<SaveState, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  failed: 'Not saved',
};

const isTyped = ({ type }: FormQuestion) => type === 'money' || type === 'count';

function focusQuestion(id: string) {
  const question = document.getElementById(id);
  question?.scrollIntoView({ block: 'center' });
  question?.querySelector('input')?.focus({ preventScroll: true });
}

/** The questions that came or went, because they can be far from the answer that caused it. */
function newsOf(before: SubmissionView, after: SubmissionView): string {
  const isIn = ({ questions }: SubmissionView) => {
    const ids = new Set(questions.map(({ id }) => id));
    return ({ id }: FormQuestion) => ids.has(id);
  };
  const added = after.questions.filter((question) => !isIn(before)(question));
  const removed = before.questions.filter((question) => !isIn(after)(question));
  return [
    added.length > 0 &&
      `${plural(added.length, 'new question')}: ${added.map(({ text }) => text).join(' ')}`,
    removed.length > 0 && `${plural(removed.length, 'question')} no longer needed.`,
  ]
    .filter(Boolean)
    .join(' ');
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
