import type { QuoteSummary } from '@parity/contracts';
import { Link } from 'react-router';

import { StatusLabel } from '../StatusLabel';
import { Button } from './controls';
import { plural } from './wording';

interface Props {
  policyId: string;
  result: Exclude<QuoteSummary['result'], { status: 'quoted' }>;
  onRetry: () => void;
}

/** Why a carrier gives no price, and what the agent can do about it. */
export function NoQuote({ policyId, result, onRetry }: Props) {
  const questions = `/policies/${policyId}/questions`;
  if (result.status === 'declined') {
    return (
      <div className="no-quote">
        <StatusLabel tone="bad">Declined</StatusLabel>
        {result.reasons.map((reason) => (
          <p key={reason}>{reason}</p>
        ))}
        <p>
          <Link to={questions}>Check the answers</Link>
        </p>
      </div>
    );
  }
  if (result.status === 'incomplete') {
    return (
      <div className="no-quote">
        <StatusLabel tone="unsure">
          Needs {plural(result.missing.length, 'more answer')}
        </StatusLabel>
        <ul>
          {result.missing.map(({ id, text }) => (
            <li key={id}>
              <Link to={`${questions}#${id}`}>{text}</Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div className="no-quote">
      <StatusLabel tone="bad">Could not be worked out</StatusLabel>
      <p>Something went wrong with this quote. It does not affect the others.</p>
      <Button onClick={onRetry}>Try again</Button>
    </div>
  );
}
