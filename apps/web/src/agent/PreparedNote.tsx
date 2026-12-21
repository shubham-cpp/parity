import type { QuotesView } from '@parity/contracts';
import { Link } from 'react-router';

import { Note } from '../Note';
import { listOf } from './wording';

interface Props {
  policyId: string;
  prepared: QuotesView['prepared'];
  /** The page with the answers does not link to itself. */
  isAnswers?: boolean;
}

/** Says what the demo filled in itself, so that nobody takes it for the work of an agent. */
export function PreparedNote({ policyId, prepared, isAnswers = false }: Props) {
  const { values, answers } = prepared;
  if (!values && !answers) return null;
  const filledIn = [
    values && 'the values of the current policy',
    answers && 'the answers about the business',
  ].filter((part) => part !== false);
  return (
    <Note>
      <strong>Prepared example.</strong> The demo filled in {listOf(filledIn)}, so that you can
      start here. {values && <Link to={`/policies/${policyId}`}>See the values</Link>}
      {values && answers && !isAnswers && '\u00a0· '}
      {answers && !isAnswers && <Link to={`/policies/${policyId}/questions`}>See the answers</Link>}
    </Note>
  );
}
