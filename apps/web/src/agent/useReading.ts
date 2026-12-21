import type { PolicyView } from '@parity/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { messageOf, readPolicy, RequestError } from '../api';

/** Of 42 measured readings most took 5 to 10 seconds, and none more than 12. */
const LONG_WAIT_MS = 12_000;

/** What to say in each phase. Only these really happen, so only these are shown. */
const texts = {
  reading: {
    title: 'The AI is reading this policy',
    text: 'This usually takes 5 to 10 seconds. You can already read the text yourself.',
  },
  long: {
    title: 'The AI is still reading',
    text: 'This takes longer than usual, up to a minute. You can read the text, or leave and come back.',
  },
  lost: {
    title: 'Parity cannot be reached',
    text: 'The reading may still be running. This page keeps asking for the result.',
  },
  failed: {
    title: 'There are no values yet',
    text: 'The reading stopped before it was finished, and nothing was stored.',
  },
  read: {
    title: 'The AI has read this policy',
    text: 'Its values are ready for you to check.',
  },
};

export interface Reading {
  phase: keyof typeof texts;
  title: string;
  text: string;
  retry: () => void;
}

/**
 * Has an opened policy read. The server decides who reads: a second tab, or this page after it was
 * loaded again, is told that a reading is running, and `PolicyPage` then asks until it has ended.
 */
export function useReading(
  policy: PolicyView,
  query: Pick<UseQueryResult, 'isError' | 'isPaused'>,
): Reading {
  const queryClient = useQueryClient();
  const queryKey = ['policy', policy.id];
  const { mutate, isIdle, isPending, isPaused, error, submittedAt } = useMutation({
    mutationFn: () => readPolicy(policy.id),
    onSuccess: async (updated) => {
      // An answer that is still on its way would bring back the policy without values.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, updated);
    },
    // The server may go on although the connection broke, or the demo may have ended.
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });

  const { state } = policy;
  const isNew = state === 'unread' && isIdle;
  useEffect(() => {
    if (isNew) mutate();
  }, [isNew, mutate]);

  const isReading = isNew || state === 'reading' || (isPending && state !== 'read');
  const [longWait, setLongWait] = useState<number>();
  useEffect(() => {
    if (!isReading) return;
    const timer = setTimeout(() => {
      setLongWait(submittedAt);
    }, LONG_WAIT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isReading, submittedAt]);

  const retry = () => {
    mutate();
  };
  const saying = (phase: Reading['phase']) => ({ phase, ...texts[phase], retry });
  if (state === 'read') return saying('read');
  if (!isReading) {
    // Once the server says that the reading ended, an earlier broken connection does not matter.
    const unreachable = error instanceof RequestError && error.status === 0;
    const known = error && !(unreachable && state === 'failed');
    return { ...saying('failed'), ...(known && { text: messageOf(error) }) };
  }
  if (isPaused || (!isPending && (query.isError || query.isPaused))) return saying('lost');
  return saying(longWait === submittedAt ? 'long' : 'reading');
}
