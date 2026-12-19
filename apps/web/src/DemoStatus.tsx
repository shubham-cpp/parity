import { StatusLabel } from '@parity/ui';
import { useQuery } from '@tanstack/react-query';
import { getHealth } from './api';
import { useOneAtATime } from './useOneAtATime';

/** Says before a visitor starts whether the demo can run. Asking also wakes a sleeping server. */
export function DemoStatus() {
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    retry: false,
    // Coming back to the tab is no reason to check and announce it again.
    refetchOnWindowFocus: false,
  });
  const runOne = useOneAtATime();
  const isDown = isError || data?.database === 'down';

  return (
    <div className="demo-status">
      <p role="status">{status()}</p>
      {isDown && (
        <button
          type="button"
          className="text-button"
          aria-disabled={isFetching}
          onClick={() => void runOne(refetch)}
        >
          Check again
        </button>
      )}
    </div>
  );

  function status() {
    if (isFetching) return <StatusLabel tone="unknown">Checking if the demo is ready</StatusLabel>;
    if (isError) return <StatusLabel tone="bad">The demo server does not answer</StatusLabel>;
    if (isDown) {
      return <StatusLabel tone="bad">The demo server cannot reach its database</StatusLabel>;
    }
    return <StatusLabel tone="good">The demo is ready</StatusLabel>;
  }
}
