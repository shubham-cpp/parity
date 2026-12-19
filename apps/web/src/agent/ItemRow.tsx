import { DownOutlined } from '@ant-design/icons';
import type { Confirmed, PolicyItems, Source } from '@parity/contracts';
import { labelOf, type ItemId, type Value } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { ItemPanel } from './ItemPanel';
import { describe } from './wording';

export interface ItemProps {
  itemId: ItemId;
  item: PolicyItems[ItemId];
  pages: string[];
  /** Whether this is a term of a coverage that the policy has. */
  hasCoverage: boolean;
  saving: boolean;
  error: string | undefined;
  /** No reply came to the last change, but the value is stored. */
  wasSaved: boolean;
  onShowInText: (source: Source) => void;
  onConfirm: (value: Value) => void;
}

export function ItemRow({
  open,
  onToggle,
  ...props
}: ItemProps & { open: boolean; onToggle: () => void }) {
  const { itemId, item } = props;
  const { value, confirmed } = item;

  return (
    <li id={itemId} className={open ? 'item item-open' : 'item'}>
      <h3>
        <button
          type="button"
          id={`${itemId}-row`}
          className="item-row"
          aria-expanded={open}
          aria-controls={`${itemId}-panel`}
          onClick={onToggle}
        >
          <span className="item-label">{labelOf(itemId)}</span>
          <span className="item-value">{describe(itemId, confirmed?.value ?? value)}</span>
          <span className="item-status">{status(item)}</span>
          <DownOutlined aria-hidden className="item-arrow" />
        </button>
      </h3>
      <div id={`${itemId}-panel`} hidden={!open} className="item-panel">
        {/* A value that was saved after all starts afresh, without the form it came from. */}
        {open && <ItemPanel key={props.wasSaved ? 'saved' : 'open'} {...props} />}
      </div>
    </li>
  );
}

const howText: Record<Confirmed['how'], string> = {
  accepted: 'Confirmed',
  corrected: 'Corrected',
  prepared: 'Prepared for the demo',
};

function status({ failure, confirmed }: PolicyItems[ItemId]) {
  if (confirmed) {
    return confirmed.value.status === 'unknown' ? (
      <StatusLabel tone="unknown">Left unknown</StatusLabel>
    ) : (
      <StatusLabel tone="good">{howText[confirmed.how]}</StatusLabel>
    );
  }
  if (failure === 'not_found') return <StatusLabel tone="unknown">Not found</StatusLabel>;
  if (failure) return <StatusLabel tone="bad">Refused</StatusLabel>;
  return <span className="item-pending">To confirm</span>;
}
