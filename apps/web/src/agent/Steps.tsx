import type { Sent } from '@parity/contracts';
import { use, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

import { Icon } from '../Icon';
import { StepsPlace } from '../steps-place';

interface Props {
  policyId: string;
  current: 'policy' | 'questions' | 'quotes' | 'review' | 'offer';
  sent: Sent;
  /** Nothing can be compared before the policy is confirmed. */
  confirmed?: boolean;
  /** Whether a carrier still needs an answer. */
  needsAnswers: boolean;
}

/**
 * Where the agent is, in the bar at the top. A step is a link as soon as it can be opened. On every
 * page it has a tick only when nothing is missing there.
 */
export function Steps({ policyId, current, sent, confirmed = true, needsAnswers }: Props) {
  const place = use(StepsPlace);
  const list = useRef<HTMLOListElement>(null);
  // A phone shows only some of the steps at once.
  useEffect(() => {
    const here = list.current?.querySelector<HTMLElement>('[aria-current]');
    if (list.current && here) list.current.scrollLeft = here.offsetLeft - list.current.offsetLeft;
  }, [place, current]);

  const base = `/policies/${policyId}`;
  const steps = [
    { id: 'policy', label: 'Policy', to: base, isDone: confirmed },
    {
      id: 'questions',
      label: 'Questions',
      to: confirmed && `${base}/questions`,
      isDone: confirmed && !needsAnswers,
    },
    // One of them was chosen.
    {
      id: 'quotes',
      label: 'Quotes',
      to: confirmed && `${base}/quotes`,
      isDone: current === 'review' || sent !== null,
    },
    // A review belongs to one quote, so before one is sent the way there is through the quotes.
    {
      id: 'review',
      label: 'Review',
      to: sent?.carrierId && `${base}/quotes/${sent.carrierId}`,
      isDone: sent !== null,
    },
    { id: 'offer', label: 'Client', to: sent !== null && `${base}/offer`, isDone: false },
  ] as const;
  return (
    place &&
    createPortal(
      <nav aria-label="Steps">
        <ol ref={list} className="steps">
          {steps.map(({ id, label, to, isDone }) => {
            const className = isDone ? 'step step-done' : 'step';
            const content = (
              <>
                {isDone && <Icon name="ok" />}
                <span>{label}</span>
              </>
            );
            let step = <span className={className}>{content}</span>;
            if (id === current) {
              step = (
                <strong className="step" aria-current="step">
                  {label}
                </strong>
              );
            } else if (to) {
              step = (
                <Link className={className} to={to}>
                  {content}
                </Link>
              );
            }
            return <li key={id}>{step}</li>;
          })}
        </ol>
      </nav>,
      place,
    )
  );
}
