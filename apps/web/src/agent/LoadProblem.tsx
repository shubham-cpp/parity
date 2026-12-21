import type { QueryObserverResult } from '@tanstack/react-query';
import { Link } from 'react-router';

import { messageOf, RequestError, sessionEnded } from '../api';
import { PageMessage } from '../PageStates';
import { Button } from './controls';

interface Props {
  /** What the page is about, such as "policy". */
  what: string;
  policyId: string;
  query: {
    error: unknown;
    isFetching: boolean;
    refetch: () => Promise<QueryObserverResult<unknown, unknown>>;
  };
}

/** Why a page of the demo has nothing to show, and what the agent can do. */
export function LoadProblem({ what, policyId, query: { error, isFetching, refetch } }: Props) {
  if (sessionEnded(error)) {
    return (
      <PageMessage title="This demo has ended">
        <p>
          A demo and everything in it is deleted after 24 hours.{' '}
          <Link to="/policies/new">Start a new demo</Link>.
        </p>
      </PageMessage>
    );
  }
  if (error instanceof RequestError && error.status === 404) {
    // Either the carrier or the whole policy is unknown. The list of quotes tells which.
    if (what === 'quote') {
      return (
        <PageMessage title="There is no such quote">
          <p>
            Check the address. It may also belong to an earlier demo. You can{' '}
            <Link to={`/policies/${policyId}/quotes`}>see all quotes</Link> or{' '}
            <Link to="/policies/new">choose a policy</Link>.
          </p>
        </PageMessage>
      );
    }
    return (
      <PageMessage title="This policy is not in your demo">
        <p>
          It may belong to an earlier demo. <Link to="/policies/new">Choose a policy</Link>.
        </p>
      </PageMessage>
    );
  }
  if (error instanceof RequestError && error.code === 'POLICY_NOT_CONFIRMED') {
    return (
      <PageMessage title="Confirm the policy first">
        <p>
          Quotes are compared with confirmed values only, and some are still open.{' '}
          <Link to={`/policies/${policyId}`}>Go on checking the policy</Link>.
        </p>
      </PageMessage>
    );
  }
  if (error instanceof RequestError && error.code === 'POLICY_NOT_READ') {
    return (
      <PageMessage title="This policy has not been read yet">
        <p>
          There are no values to compare so far.{' '}
          <Link to={`/policies/${policyId}`}>Go to the policy</Link>.
        </p>
      </PageMessage>
    );
  }
  return (
    <PageMessage title={`The ${what} did not load`}>
      <p>{messageOf(error)}</p>
      <Button loading={isFetching} onClick={() => void refetch()}>
        Try again
      </Button>
    </PageMessage>
  );
}
