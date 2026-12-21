import type { FormQuestion, SaveSubmission, SubmissionView } from '@parity/contracts';

import { messageOf } from '../api';
import { Button } from './controls';
import type { SaveState } from './drafts';
import { questionOf, savedIn, typedIn } from './form-state';
import { answerText } from './QuestionField';

interface HeldProps {
  typed: SaveSubmission;
  view: SubmissionView;
  loaded: SubmissionView;
  onSettle: (keepTyped: boolean) => void;
}

/** The same questions have other answers now. The agent says which ones are right. */
export function HeldAnswers({ typed, view, loaded, onSettle }: HeldProps) {
  return (
    <div className="float save-failed" role="alert">
      <p>
        <strong>Changed in another window.</strong> What you entered here is not saved. Which
        answers are right?
      </p>
      <ul>
        {typedIn(typed).map(({ id, answer }) => {
          const question = questionOf(view, id) ?? questionOf(loaded, id);
          return (
            question && (
              <li key={id}>
                {question.text} You entered: <strong>{answerText(question, answer)}</strong>. Saved
                now: <strong>{answerText(question, savedIn(view, id))}</strong>.
              </li>
            )
          );
        })}
      </ul>
      <div className="actions">
        <Button
          onClick={() => {
            onSettle(true);
          }}
        >
          Save what I entered
        </Button>
        <Button
          onClick={() => {
            onSettle(false);
          }}
        >
          Use the saved answers
        </Button>
      </div>
    </div>
  );
}

interface NotSavedProps {
  save: SaveState;
  /** The questions whose text is no answer. */
  invalid: readonly FormQuestion[];
  onRetry: () => void;
  /** Only when the agent is on the way to another page. */
  leaving?: { onLeave: () => void; onStay: () => void };
}

export function NotSaved({ save, invalid, onRetry, leaving }: NotSavedProps) {
  return (
    <div className="float save-failed" role="alert">
      <p>
        <strong>Not saved.</strong>{' '}
        {save.name === 'failed'
          ? messageOf(save.error)
          : `Correct this first: ${invalid.map(({ text }) => text).join(' ')}`}
      </p>
      <div className="actions">
        {save.name === 'failed' && <Button onClick={onRetry}>Try again</Button>}
        {leaving && (
          <>
            <Button onClick={leaving.onLeave}>Leave without saving</Button>
            <Button onClick={leaving.onStay}>Stay here</Button>
          </>
        )}
      </div>
    </div>
  );
}
