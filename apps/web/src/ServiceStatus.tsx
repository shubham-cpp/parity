import { ReloadOutlined } from '@ant-design/icons';
import { StatusLabel } from '@parity/ui';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'antd';
import { getHealth } from './api';

export function ServiceStatus() {
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['health'],
    queryFn: getHealth,
    retry: false,
  });

  return (
    <section className="panel status" aria-labelledby="status">
      <h2 id="status">Service status</h2>
      <dl aria-live="polite" aria-busy={isFetching}>
        <div>
          <dt>API</dt>
          <dd>{apiStatus()}</dd>
        </div>
        <div>
          <dt>Database</dt>
          <dd>{databaseStatus()}</dd>
        </div>
      </dl>
      {/* The spinner replaces the icon, so the button keeps its width. */}
      <Button
        icon={<ReloadOutlined aria-hidden />}
        loading={isFetching}
        onClick={() => void refetch()}
      >
        Check again
      </Button>
    </section>
  );

  function apiStatus() {
    if (isError) return <StatusLabel tone="bad">Not reachable</StatusLabel>;
    if (!data) return <StatusLabel tone="unknown">Checking</StatusLabel>;
    return <StatusLabel tone="good">Running</StatusLabel>;
  }

  function databaseStatus() {
    if (isError) return <StatusLabel tone="unknown">Unknown while the API is down</StatusLabel>;
    if (!data) return <StatusLabel tone="unknown">Checking</StatusLabel>;
    return data.database === 'up' ? (
      <StatusLabel tone="good">Connected</StatusLabel>
    ) : (
      <StatusLabel tone="bad">Not reachable</StatusLabel>
    );
  }
}
