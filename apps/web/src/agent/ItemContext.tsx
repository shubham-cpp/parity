import type { Mention, Source } from '@parity/contracts';
import { explanations } from '@parity/coverage';

import { Button } from './controls';
import type { ItemProps } from './Item';
import { surroundingsOf } from './surroundings';
import { quoteOf } from './written-same';

/** Where the policy's words stand, and what else there is to read about the item. */
export function ItemContext({ itemId, item, pages, onShowInText }: ItemProps) {
  const { source, mentions } = item;
  return (
    <>
      {source && <Excerpt pages={pages} source={source} />}
      {source && (
        <Button
          variant="link"
          size="small"
          className="show-in-text"
          disabled={false} // also while everything else is locked
          onClick={() => {
            onShowInText(source);
          }}
        >
          Show in the text
        </Button>
      )}
      {mentions.length > 0 && (
        <OtherLines mentions={mentions} pages={pages} onShowInText={onShowInText} />
      )}
      <p className="item-explanation">{explanations[itemId]}</p>
    </>
  );
}

/** The source as it stands in the policy, with the lines around it. */
function Excerpt({ pages, source }: { pages: string[]; source: Source }) {
  const { heading, before, lines, after } = surroundingsOf(pages, source);
  const page = (line: Source) =>
    line.page !== source.page && <small className="excerpt-page">Page {line.page}: </small>;
  return (
    <figure className="excerpt">
      <figcaption>
        Page {source.page}
        {heading && `, under “${heading}”`}
      </figcaption>
      <blockquote>
        {before.map((line) => (
          <p key={`${line.page}-${line.start}`}>
            {page(line)}
            {line.text}
          </p>
        ))}
        {lines.map(({ text, start }) => {
          const from = Math.max(source.start - start, 0);
          const to = Math.max(source.end - start, 0);
          return (
            <p key={start} className="excerpt-line">
              {text.slice(0, from)}
              <mark>{text.slice(from, to)}</mark>
              {text.slice(to)}
            </p>
          );
        })}
        {after.map((line) => (
          <p key={`${line.page}-${line.start}`}>
            {page(line)}
            {line.text}
          </p>
        ))}
      </blockquote>
    </figure>
  );
}

interface OtherLinesProps {
  mentions: Mention[];
  pages: string[];
  onShowInText: (source: Source) => void;
}

function OtherLines({ mentions, pages, onShowInText }: OtherLinesProps) {
  return (
    <details className="mentions">
      <summary>
        {mentions.length === 1
          ? 'Read the other line about this'
          : `Read the ${mentions.length} other lines about this`}
      </summary>
      <ul>
        {mentions.map((mention) => (
          <li key={`${mention.page}-${mention.start}`}>
            <q>{quoteOf({ source: mention }, pages)}</q>
            <Button
              variant="link"
              size="small"
              disabled={false}
              onClick={() => {
                onShowInText(mention);
              }}
            >
              Show on page {mention.page}
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
