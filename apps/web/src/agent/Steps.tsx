import type { Sent } from '@parity/contracts';
import { Icon } from '@parity/ui';
import { use, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { StepsPlace } from '../steps-place';

interface Props {
  policyId: string;
  current: 'policy' | 'questions' | 'quotes' | 'review' | 'offer';
  sent: Sent;
  /** Nothing can be compared before the policy is confirmed. */
  confirmed?: boolean;
  /** A carrier still needs answers, so the questions are not done. */
  isWaiting?: boolean;
}

/** Where the agent is, in the bar at the top. A step is a link as soon as it can be opened. */
export function Steps({ policyId, current, sent, confirmed = true, isWaiting = false }: Props) {
  const place = use(StepsPlace);
  const list = useRef<HTMLOListElement>(null);
  // A phone shows only some of the steps at once.
  useEffect(() => {
    const here = list.current?.querySelector<HTMLElement>('[aria-current]');
    if (list.current && here) list.current.scrollLeft = here.offsetLeft - list.current.offsetLeft;
  }, [place, current]);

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
    place &&
    createPortal(
      <nav aria-label="Steps">
        <ol ref={list} className="steps">
          {steps.map(({ id, label, to }, index) => {
            const content = (
              <>
                {index < position && !(isWaiting && id === 'questions') && <Icon name="ok" />}
                {label}
              </>
            );
            return (
              <li key={id}>
                {id === current ? (
                  <strong className="step" aria-current="step">
                    {label}
                  </strong>
                ) : to ? (
                  <Link className="step" to={to}>
                    {content}
                  </Link>
                ) : (
                  <span className="step">{content}</span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>,
      place,
    )
  );
}
