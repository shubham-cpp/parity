import { Button } from 'antd';
import { useState } from 'react';
import { useFocusReturn } from './focus-return';

/** Asks first when there are answers that would be replaced. */
export function ExampleAnswers({ hasAnswers, onUse }: { hasAnswers: boolean; onUse: () => void }) {
  const [isAsking, setIsAsking] = useState(false);
  const opener = useFocusReturn(isAsking);
  return (
    <div className="origin">
      <strong>Example data</strong>
      <p>
        This business is made up, so nobody can look its answers up. You can fill the form with
        made-up ones. They replace what is in the form.
      </p>
      {isAsking ? (
        <div className="item-actions" role="group" aria-label="Replace your answers?">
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
    </div>
  );
}
