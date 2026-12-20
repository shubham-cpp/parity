import type { PolicyItems } from '@parity/contracts';
import { itemIds, labelOf } from '@parity/coverage';
import { describe } from './wording';

interface Props {
  isReading: boolean;
  /**
   * The values that came while the agent was busy with the page. They fill in here, and nothing moves
   * until the agent asks to check them.
   */
  items: PolicyItems | undefined;
}

/** The items that the AI looks for. */
export function WaitingItems({ isReading, items }: Props) {
  const isWaiting = isReading && !items;
  return (
    <>
      <div className="check-head">
        <div>
          <h2 id="values" tabIndex={-1} className="section-title">
            {itemIds.length} values to {items ? 'check' : 'find'}
          </h2>
          <ol className="what-happens">
            <li aria-current={isWaiting ? 'step' : undefined}>
              {isWaiting ? 'Now: the' : 'The'} AI suggests a value and a quote for each item.
            </li>
            <li>Then code checks that each quote is really in the policy.</li>
            <li>Then you confirm each value.</li>
          </ol>
          <p className="to-text">
            <a href="#policy-text">Read the policy text</a>
          </p>
        </div>
      </div>
      <ul className="items" aria-labelledby="values">
        {itemIds.map((itemId) => (
          <li key={itemId}>
            <h3 className="item-row">
              <span className="item-label">{labelOf(itemId)}</span>
              <span className="item-value">
                {items && describe(itemId, items[itemId].value)}
                {isWaiting && <span aria-hidden className="item-blank" />}
              </span>
              <span className="item-status item-pending">
                {items ? 'To confirm' : isReading ? 'Waiting' : 'Not read yet'}
              </span>
            </h3>
          </li>
        ))}
      </ul>
    </>
  );
}
