import './start.css';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';

import { addPreparedPolicy, getDemo, messageOf } from './api';
import { CoverStrip } from './CoverStrip';
import { DemoStatus } from './DemoStatus';
import { example, policyWords } from './example';
import { FreshDemo } from './FreshDemo';
import { Icon } from './Icon';
import { Note } from './Note';
import { PageTitle } from './PageTitle';
import { StatusLabel } from './StatusLabel';
import { useOneAtATime } from './useOneAtATime';
import { dollars } from './wording';

export function StartPage() {
  const [lost] = example.items;
  return (
    <>
      <section className="hero">
        <Light />
        <PageTitle>See what a cheaper policy leaves out</PageTitle>
        <p className="lede">
          Parity compares a business’s policy with each new quote and shows every loss. Nobody can
          switch until each one is restored or accepted in writing.
        </p>
        <Start />
        <div className="fan">
          <div className="side side-policy" aria-hidden>
            <p className="meta">Current policy</p>
            <p className="side-title">Check each value</p>
            {example.items.map(({ itemId, label, today }) => (
              <p key={itemId}>
                <strong>{label}</strong>
                <span className="words">
                  {label} {today}
                </span>
              </p>
            ))}
          </div>
          <Example />
          <div className="side side-owner" aria-hidden>
            <p className="meta">For the owner</p>
            <p className="side-title">Accept in writing</p>
            <p>{lost?.label} is not covered by this policy.</p>
            <p>
              <strong>Your full name</strong>
            </p>
            <span className="side-field" />
            <span className="button button-main">Accept and sign</span>
          </div>
        </div>
      </section>

      <section className="frame" aria-labelledby="plan">
        <h2 id="plan" className="visually-hidden">
          How a check works
        </h2>
        <ol className="cells">
          <li>
            <div className="cell-picture" aria-hidden>
              <div>
                <span className="words">{policyWords.text}</span>
              </div>
              <span className="meta">Policy, page {policyWords.page}</span>
            </div>
            <h3>Read the current policy</h3>
            <p>
              AI suggests each value and shows where it stands in the text. An agent confirms it.
            </p>
          </li>
          <li>
            <div className="cell-picture" aria-hidden>
              <CoverStrip counts={noDifference} total={example.total} />
              <CoverStrip counts={example.bare} total={example.total} />
            </div>
            <h3>Compare it with each quote</h3>
            <p>Fixed, tested rules find every difference. The same input gives the same answer.</p>
          </li>
          <li>
            <div className="cell-picture" aria-hidden>
              <StatusLabel tone="good">
                Restored to {example.items.find(({ restoredTo }) => restoredTo)?.restoredTo}
              </StatusLabel>
              <StatusLabel tone="plain">Accepted by the owner</StatusLabel>
            </div>
            <h3>Settle every loss</h3>
            <p>
              The agent restores the coverage, or the business owner accepts the loss and signs.
            </p>
          </li>
        </ol>
        <Note className="both-sides">
          <strong>You play both sides:</strong> the agent on this screen, and the business owner on
          a phone or in another window. The last step binds a made-up policy.
        </Note>
      </section>
    </>
  );
}

const noDifference = { lost: 0, reduced: 0, unclear: 0, improved: 0, gained: 0 };

declare module 'react' {
  interface CSSProperties {
    /** How many bars stand between one of the light and the middle. */
    '--from-middle'?: number;
  }
}

/** Only a decoration: one bar for each cover, rising from the middle. */
function Light() {
  return (
    <div className="light" aria-hidden>
      {Array.from({ length: example.total }, (_, index) => {
        const fromMiddle = Math.floor(Math.abs(index - (example.total - 1) / 2));
        return <i key={index} style={{ '--from-middle': fromMiddle }} />;
      })}
    </div>
  );
}

function Start() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const runOne = useOneAtATime();
  const prepared = useMutation({
    mutationFn: addPreparedPolicy,
    onSuccess: (policy) => {
      // The policy page may still have the bakery from before its values were filled in.
      queryClient.setQueryData(['policy', policy.id], policy);
      return navigate(`/policies/${policy.id}/quotes`);
    },
  });
  // Without an answer, nothing is said about an earlier demo.
  const running = useQuery({ queryKey: ['demo'], queryFn: getDemo, retry: false, gcTime: 0 });
  const hasDemo = running.data?.demo?.isEmpty === false;
  return (
    <div className="start">
      <div className="start-ways">
        <Link to="/policies/new" className="button button-main button-pill">
          Try the demo
        </Link>
        <button
          type="button"
          className="go"
          aria-disabled={prepared.isPending}
          aria-describedby="skip"
          onClick={() => void runOne(() => prepared.mutateAsync())}
        >
          {prepared.isPending ? 'Opening the bakery…' : 'Skip ahead to the three quotes'}
          <Icon name="right" />
        </button>
        <span id="skip" hidden>
          Opens a prepared bakery at step 3. The demo has filled in its values and answers.
        </span>
      </div>
      {prepared.isError && (
        <p className="field-error" role="alert">
          {messageOf(prepared.error)}
        </p>
      )}
      <p>No account needed. Everything is deleted after 24 hours.</p>
      <DemoStatus />
      {hasDemo && (
        <div className="start-again">
          <p>You already have a demo in this browser. Both ways continue it.</p>
          <FreshDemo className="text-button" />
        </div>
      )}
    </div>
  );
}

/** One real result, so that a visitor sees the problem before they start. */
function Example() {
  const { business, todayCents, quoteCents, restored, total, items } = example;
  return (
    <figure className="example">
      <figcaption className="meta">{business}, a fictional client</figcaption>
      <p className="example-prices">
        <span className="price">
          {dollars(todayCents - quoteCents)} less
          <span className="visually-hidden"> than today</span>
        </span>{' '}
        <span className="meta">
          {dollars(todayCents)}
          <span className="visually-hidden"> a year today,</span> <span aria-hidden>→</span>{' '}
          {dollars(quoteCents)} a year<span className="visually-hidden"> with a new quote</span>
        </span>
      </p>
      <CoverStrip counts={restored} total={total} />
      <ul>
        {items.map(({ itemId, label, today, offered, restoredTo }) => (
          <li key={itemId}>
            <strong>{label}</strong>
            <span>
              <span className="example-today">
                {today} <span aria-hidden>→</span>
              </span>
              <span className="visually-hidden">today, in the quote</span> {offered}
            </span>
            <span>
              <StatusLabel tone={restoredTo ? 'good' : 'bad'}>
                {restoredTo
                  ? `Restored to ${restoredTo} by the agent`
                  : 'Lost, unless the owner accepts it'}
              </StatusLabel>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
