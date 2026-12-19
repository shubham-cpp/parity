import { DownOutlined } from '@ant-design/icons';
import type { PolicyItems } from '@parity/contracts';
import { catalogue, type ItemId, type Value } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { Button } from 'antd';
import { ItemForm } from './ItemForm';
import { describe, flagText } from './wording';

interface Props {
  itemId: ItemId;
  item: PolicyItems[ItemId];
  pages: string[];
  open: boolean;
  saving: boolean;
  error: string | undefined;
  onToggle: () => void;
  onShowInText: () => void;
  onConfirm: (value: Value) => void;
}

export function ItemRow(props: Props) {
  const { itemId, item, pages, open, saving, error, onToggle, onShowInText, onConfirm } = props;
  const { value, flag, claimed, source, confirmed } = item;
  const { label, explanation } = catalogue[itemId];

  return (
    <li className={open ? 'item item-open' : 'item'}>
      <h3>
        <button
          type="button"
          id={`${itemId}-row`}
          className="item-row"
          aria-expanded={open}
          aria-controls={`${itemId}-panel`}
          onClick={onToggle}
        >
          <span className="item-label">{label}</span>
          <span className="item-value">{describe(itemId, confirmed ?? value)}</span>
          <span className="item-status">{status()}</span>
          <DownOutlined aria-hidden className="item-arrow" />
        </button>
      </h3>
      <div id={`${itemId}-panel`} hidden={!open} className="item-panel">
        {open && (
          <>
            <p className="item-explanation">{explanation}</p>
            {flag && <p className="item-flag">{flagText[flag]}</p>}
            {claimed && (
              <p>
                Value that was refused: <strong>{describe(itemId, claimed)}</strong>
              </p>
            )}
            {source && (
              <figure className="item-source">
                <blockquote>{pages[source.page - 1]?.slice(source.start, source.end)}</blockquote>
                <figcaption>
                  Page {source.page}
                  <Button type="link" size="small" onClick={onShowInText}>
                    Show in the text
                  </Button>
                </figcaption>
              </figure>
            )}
            <ItemForm
              itemId={itemId}
              // A refused value is never filled in: the agent has to choose.
              initial={confirmed ?? (flag ? null : value)}
              saving={saving}
              error={error}
              onConfirm={onConfirm}
            />
          </>
        )}
      </div>
    </li>
  );

  function status() {
    if (confirmed) {
      return confirmed.status === 'unknown' ? (
        <StatusLabel tone="unknown">Left unknown</StatusLabel>
      ) : (
        <StatusLabel tone="good">Confirmed</StatusLabel>
      );
    }
    if (flag === 'not_found') return <StatusLabel tone="unknown">Not found</StatusLabel>;
    if (flag) return <StatusLabel tone="bad">Failed the check</StatusLabel>;
    return <span className="item-pending">To confirm</span>;
  }
}
