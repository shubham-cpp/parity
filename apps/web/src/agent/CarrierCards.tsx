import type { CarrierName, FormQuestion } from '@parity/contracts';
import { Popover } from 'antd';
import { useRef, useState } from 'react';
import type { ComponentProps, Dispatch, SetStateAction } from 'react';

export interface Asked {
  question: FormQuestion;
  /** In words. Undefined while there is no answer. */
  answer: string | undefined;
}

interface Props {
  carriers: readonly CarrierName[];
  /** Every question of the form, in the order it is shown. */
  asked: readonly Asked[];
  /** The carrier whose questions are shown. */
  shown: string | undefined;
  onShow: Dispatch<SetStateAction<string | undefined>>;
  onGo: (questionId: string) => void;
}

/** What each carrier still needs. The same answers fill all of them. */
export function CarrierCards({ carriers, asked, shown, onShow, onGo }: Props) {
  /** The carrier that was pressed. Its list stays until the agent closes it. */
  const [kept, setKept] = useState<string>();
  const cards = useRef<HTMLUListElement>(null);
  const isStaying = (id: string) => shown === id && kept === id;
  const isInUse = () =>
    (shown !== undefined && isStaying(shown)) ||
    cards.current?.querySelector('.carrier-list')?.contains(document.activeElement) === true;

  return (
    <ul ref={cards} className="carriers" aria-label="What each carrier still needs">
      {carriers.map((carrier) => (
        <CarrierCard
          key={carrier.id}
          carrier={carrier}
          asked={asked.filter(({ question }) => question.neededBy.includes(carrier.id))}
          isShown={shown === carrier.id}
          isStaying={isStaying(carrier.id)}
          onShow={(isShown, isKept = false) => {
            setKept(isKept ? carrier.id : undefined);
            // Another list can be open by the time this one closes.
            onShow((id) => shownAfter(id, carrier.id, isShown));
          }}
          onPoint={(isShown) => {
            if (!isInUse()) {
              onShow((id) => shownAfter(id, carrier.id, isShown));
            }
          }}
          onGo={onGo}
        />
      ))}
    </ul>
  );
}

/** Which list is open after this one opens or closes. */
function shownAfter(id: string | undefined, carrierId: string, isShown: boolean) {
  if (isShown) return carrierId;
  return id === carrierId ? undefined : id;
}

interface CardProps {
  carrier: CarrierName;
  asked: readonly Asked[];
  isShown: boolean;
  /** Pressed, so it stays until the agent closes it. Pointing at it or tabbing to it only looks. */
  isStaying: boolean;
  onShow: (isShown: boolean, isKept?: boolean) => void;
  /** The mouse came or went. */
  onPoint: (isShown: boolean) => void;
  onGo: (questionId: string) => void;
}

function CarrierCard(props: CardProps) {
  const { carrier, asked, isShown, isStaying, onShow, onPoint, onGo } = props;
  const button = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  /** A finger also enters and leaves, but it cannot only look. */
  const isTouch = useRef(false);
  const open = asked.filter(({ answer }) => answer === undefined);
  const done = asked.filter(({ answer }) => answer !== undefined);

  const list = (
    // It can take the focus, so that a press on its text does not count as leaving it.
    <div ref={content} className="carrier-list" tabIndex={-1}>
      <p>
        <strong>What {carrier.name} asks.</strong> It is a fictional carrier, made for this demo.
      </p>
      {open.length > 0 && (
        <>
          <h3>Still open</h3>
          <ul>
            {open.map(({ question }) => (
              <li key={question.id}>
                <button
                  type="button"
                  className="carrier-question"
                  tabIndex={isStaying ? 0 : -1}
                  onClick={() => {
                    onShow(false);
                    onGo(question.id);
                  }}
                >
                  {question.text}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {done.length > 0 && (
        <>
          <h3>Answered</h3>
          <ul>
            {done.map(({ question, answer }) => (
              <li key={question.id} className="carrier-answer">
                {question.text} <strong>{answer}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );

  return (
    <li
      onPointerEnter={({ pointerType }) => {
        isTouch.current = pointerType === 'touch';
      }}
      onBlur={({ currentTarget, relatedTarget }) => {
        if (isShown && !currentTarget.contains(relatedTarget)) onShow(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !isShown) return;
        onShow(false);
        button.current?.focus();
      }}
    >
      <Popover
        open={isShown}
        content={list}
        trigger="hover"
        placement="bottomLeft"
        mouseEnterDelay={0.15}
        mouseLeaveDelay={0.3}
        destroyOnHidden
        classNames={{ root: 'carrier-popover' }}
        // Right after the button, so that the next Tab goes into it.
        getPopupContainer={(trigger) => trigger.parentElement ?? document.body}
        onOpenChange={(isHovered) => {
          if (!isTouch.current) onPoint(isHovered);
        }}
        // In the middle of a phone's screen, it fits neither above the button nor below it.
        afterOpenChange={(isOpen) => {
          if (isOpen && isStaying) content.current?.scrollIntoView({ block: 'nearest' });
        }}
      >
        <CardButton
          ref={button}
          type="button"
          className="carrier"
          aria-expanded={isStaying}
          onFocus={({ currentTarget }) => {
            if (!isShown && currentTarget.matches(':focus-visible')) onShow(true);
          }}
          onClick={({ currentTarget }) => {
            currentTarget.focus(); // Safari does not, and the list closes when the focus leaves it
            onShow(!isStaying, !isStaying);
          }}
        >
          <span className="carrier-name">{carrier.name}</span>{' '}
          <span className="carrier-state">
            {open.length === 0 ? (
              '✓ All answered'
            ) : (
              <>
                <span className="visually-hidden">Needs</span> {open.length} more
              </>
            )}
          </span>
          <progress max={asked.length} value={done.length} aria-hidden />
        </CardButton>
      </Popover>
    </li>
  );
}

/** Without the description that Ant Design adds, which would read the whole list with the name. */
const CardButton = ({ 'aria-describedby': _, ...props }: ComponentProps<'button'>) => (
  <button type="button" {...props} />
);
