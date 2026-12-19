import { StatusLabel } from '@parity/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { addPreparedPolicy, getDemo, messageOf } from './api';
import { DemoStatus } from './DemoStatus';
import { example } from './example';
import { FreshDemo } from './FreshDemo';
import { PageTitle } from './PageTitle';
import { useOneAtATime } from './useOneAtATime';
import { dollars, differenceText } from './wording';

export function StartPage() {
  return (
    <>
      <section className="hero">
        <div className="intro">
          <PageTitle>See what a cheaper policy leaves out</PageTitle>
          <p className="lede">
            A lower price can hide lost coverage, and a business may only find out when it makes a
            claim. Parity compares its policy with each new quote and shows every loss. Nobody can
            switch until each one is restored or accepted in writing.
          </p>
          <Start />
        </div>
        <Example />
      </section>

      <section className="panel" aria-labelledby="plan">
        <h2 id="plan">How a check works</h2>
        <ol className="steps">
          <li>
            <h3>Read the current policy</h3>
            <p>
              AI suggests each value and shows where it stands in the text. An agent confirms it.
            </p>
          </li>
          <li>
            <h3>Compare it with each quote</h3>
            <p>Fixed, tested rules find every difference. The same input gives the same answer.</p>
          </li>
          <li>
            <h3>Settle every loss</h3>
            <p>
              The agent restores the coverage, or the business owner accepts the loss and signs.
            </p>
          </li>
        </ol>
        <p className="note">
          You play both sides: the agent on this screen, and the business owner on a phone or in
          another window. The last step binds a made-up policy.
        </p>
      </section>
    </>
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
      <Link to="/policies/new" className="cta">
        Try the demo
      </Link>
      <div>
        <button
          type="button"
          className="button"
          aria-disabled={prepared.isPending}
          aria-describedby="skip"
          onClick={() => void runOne(() => prepared.mutateAsync())}
        >
          {prepared.isPending ? 'Opening the bakery…' : 'Skip ahead to the three quotes'}
        </button>
        <p id="skip" className="cta-note">
          Opens a prepared bakery at step 3. The demo has filled in its values and answers.
        </p>
        {prepared.isError && (
          <p className="start-error" role="alert">
            {messageOf(prepared.error)}
          </p>
        )}
      </div>
      <p className="cta-note">No account needed. Everything is deleted after 24 hours.</p>
      {hasDemo && (
        <div>
          <p className="cta-note">
            You already have a demo in this browser. Both ways continue it.
          </p>
          <FreshDemo className="text-button" />
        </div>
      )}
      <DemoStatus />
    </div>
  );
}

/** One real result, so that a visitor sees the problem before they start. */
function Example() {
  const { business, todayCents, quoteCents, items } = example;
  return (
    <figure className="example">
      <figcaption>
        <strong>{business}</strong>, a fictional client, and one of its three quotes
      </figcaption>
      <dl className="example-prices">
        <div>
          <dt>Today</dt>
          <dd>{dollars(todayCents)} a year</dd>
        </div>
        <div>
          <dt>New quote</dt>
          <dd>{dollars(quoteCents)} a year</dd>
        </div>
      </dl>
      <p className="example-difference">{differenceText(quoteCents - todayCents)}, but:</p>
      <ul>
        {items.map(({ itemId, label, today, offered, restoredTo }) => (
          <li key={itemId} className={restoredTo ? undefined : 'example-lost'}>
            <span className="example-item">{label}</span>
            <span className="example-values">
              {today} <span aria-hidden>→</span>
              <span className="visually-hidden">today, in the quote</span> {offered}
            </span>
            <StatusLabel tone={restoredTo ? 'good' : 'bad'}>
              {restoredTo
                ? `Restored to ${restoredTo} by the agent`
                : 'Lost, unless the owner accepts it'}
            </StatusLabel>
          </li>
        ))}
      </ul>
    </figure>
  );
}
