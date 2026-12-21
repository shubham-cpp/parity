import { useState } from 'react';

import { Note } from '../Note';
import { Button } from './controls';
import { useFocusReturn } from './focus-return';

/** Asks first when there are answers that would be replaced. */
export function ExampleAnswers({ hasAnswers, onUse }: { hasAnswers: boolean; onUse: () => void }) {
  const [isAsking, setIsAsking] = useState(false);
  const opener = useFocusReturn(isAsking);
  return (
    <Note className="example-note">
      <p>
        <strong>Example data.</strong> This business is made up. You can fill the form with made-up
        answers. They replace yours.
      </p>
      {isAsking ? (
        <div className="actions" role="group" aria-label="Replace your answers?">
          <Button
            autoFocus
            onClick={() => {
              setIsAsking(false);
              onUse();
            }}
          >
            Replace my answers
          </Button>
          <Button
            onClick={() => {
              setIsAsking(false);
            }}
          >
            Keep my answers
          </Button>
        </div>
      ) : (
        <Button
          ref={opener}
          onClick={() => {
            if (hasAnswers) setIsAsking(true);
            else onUse();
          }}
        >
          Use example answers
        </Button>
      )}
    </Note>
  );
}
