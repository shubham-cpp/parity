import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { leavesOffer, messageOf, startFreshDemo } from './api';
import { useOneAtATime } from './useOneAtATime';

interface Props {
  /** An offer of the policy on this page is out. For any other one, the server says so. */
  isOfferOut?: boolean;
  className?: 'button' | 'text-button';
}

function startLabel(isPending: boolean, leaves: boolean) {
  if (isPending) return 'Starting…';
  return leaves ? 'Leave the offer and start fresh' : 'Start fresh';
}

/** Starts again in an empty demo. Says first what becomes of the old one. */
export function FreshDemo({ isOfferOut = false, className = 'button' }: Props) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const runOne = useOneAtATime();
  const [isOpen, setIsOpen] = useState(false);
  const start = useMutation({
    mutationFn: startFreshDemo,
    onSuccess: async () => {
      await navigate('/policies/new');
      // What was loaded belongs to the old demo.
      queryClient.removeQueries({ type: 'inactive' });
    },
  });
  const leaves = isOfferOut || leavesOffer(start.error);

  const opener = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen) panel.current?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen, leaves]);

  if (!isOpen) {
    return (
      <button
        ref={opener}
        type="button"
        className={className}
        onClick={() => {
          start.reset();
          setIsOpen(true);
        }}
      >
        Start a fresh demo
      </button>
    );
  }
  return (
    <div
      ref={panel}
      tabIndex={-1}
      role="group"
      className="float fresh-demo"
      aria-labelledby="fresh-title"
      aria-describedby="fresh-text"
    >
      <p id="fresh-title">
        <strong>
          {leaves ? 'An offer is still out. Leave it and start fresh?' : 'Start a fresh demo?'}
        </strong>
      </p>
      <p id="fresh-text">
        {leaves
          ? 'The client can still open their link and answer. But you can no longer see that, bind the policy or take the offer back.'
          : 'You get an empty demo. You cannot come back to this one, and it is deleted when its 24 hours are over. Until then, a link that you sent to a client keeps working.'}
      </p>
      {start.isError && !leavesOffer(start.error) && (
        <p className="field-error" role="alert">
          {messageOf(start.error)}
        </p>
      )}
      <div className="actions">
        {/* First, so that a double click on the button before this question changes nothing. */}
        <button
          type="button"
          className="button"
          onClick={() => {
            if (!start.isPending) setIsOpen(false);
          }}
        >
          Keep this demo
        </button>
        <button
          type="button"
          className="button"
          aria-disabled={start.isPending}
          onClick={() => void runOne(() => start.mutateAsync(leaves))}
        >
          {startLabel(start.isPending, leaves)}
        </button>
      </div>
    </div>
  );
}
