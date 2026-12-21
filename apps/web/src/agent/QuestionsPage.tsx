import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';

import { getSubmission } from '../api';
import { PageLoading } from '../PageStates';
import { LoadProblem } from './LoadProblem';
import { alwaysFresh } from './queries';
import { QuestionForm } from './QuestionForm';

export function QuestionsPage() {
  const { id = '' } = useParams();
  const submission = useQuery({
    queryKey: ['submission', id],
    queryFn: (context) => getSubmission(id, context),
    ...alwaysFresh,
    // From then on the form itself is the newest state.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  if (submission.error) return <LoadProblem what="form" policyId={id} query={submission} />;
  if (!submission.data) return <PageLoading />;
  return (
    <QuestionForm
      key={id}
      loaded={submission.data}
      onSessionEnded={() => void submission.refetch()}
    />
  );
}
