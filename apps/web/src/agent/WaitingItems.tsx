import { catalogue, itemIds } from '@parity/coverage';

/** The items that the AI looks for, in rows as high as those that will hold the values. */
export function WaitingItems({ isReading }: { isReading: boolean }) {
  return (
    <>
      <div className="check-head">
        <div>
          <h2 id="values" tabIndex={-1} className="section-title">
            {itemIds.length} values to find
          </h2>
          <ol className="what-happens">
            <li aria-current={isReading ? 'step' : undefined}>
              {isReading ? 'Now: the' : 'The'} AI suggests a value and a quote for each item.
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
          <li key={itemId} className="item">
            <h3 className="item-row item-waiting">
              <span className="item-label">{catalogue[itemId].label}</span>
              <span className="item-value">
                {isReading && <span aria-hidden className="item-blank" />}
              </span>
              <span className="item-status item-pending">
                {isReading ? 'Waiting' : 'Not read yet'}
              </span>
            </h3>
          </li>
        ))}
      </ul>
    </>
  );
}
