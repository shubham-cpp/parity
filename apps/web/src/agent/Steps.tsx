import type { Sent } from '@parity/contracts';
import { Link } from 'react-router';

interface Props {
  policyId: string;
  current: 'policy' | 'questions' | 'quotes' | 'review' | 'offer';
  sent: Sent;
  /** Nothing can be compared before the policy is confirmed. */
  confirmed?: boolean;
}

/** Where the agent is. A step is a link as soon as it can be opened. */
export function Steps({ policyId, current, sent, confirmed = true }: Props) {
  const base = `/policies/${policyId}`;
  const steps = [
    { id: 'policy', label: 'Policy', to: base },
    { id: 'questions', label: 'Questions', to: confirmed && `${base}/questions` },
    { id: 'quotes', label: 'Quotes', to: confirmed && `${base}/quotes` },
    // A review belongs to one quote, so before one is sent the way there is through the quotes.
    { id: 'review', label: 'Review', to: sent?.carrierId && `${base}/quotes/${sent.carrierId}` },
    { id: 'offer', label: 'Client', to: sent !== null && `${base}/offer` },
  ] as const;
  const position = steps.findIndex(({ id }) => id === current);
  return (
    <nav aria-label="Steps">
      <ol className="case-steps">
        {steps.map(({ id, label, to }, index) => (
          <li key={id} className={index <= position ? 'case-step-reached' : undefined}>
            {id === current ? (
              <strong aria-current="step">{label}</strong>
            ) : to ? (
              <Link to={to}>{label}</Link>
            ) : (
              <span>{label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
