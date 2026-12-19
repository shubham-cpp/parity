import { colors } from '@parity/ui/tokens';
import { Button, QRCode } from 'antd';
import { useRef, useState } from 'react';

/** The link for the client, to copy, scan or open here. */
export function SharePanel({ link }: { link: string | null }) {
  const field = useRef<HTMLInputElement>(null);
  const [news, setNews] = useState('');
  if (!link) {
    return (
      <section aria-labelledby="share">
        <h2 id="share" className="section-title">
          The link is not available here
        </h2>
        <p className="section-note">
          For safety it is shown only in the window that sent the offer, and Parity does not store
          it. If you need a new one, take the offer back and send it again.
        </p>
      </section>
    );
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNews('Link copied.');
    } catch {
      field.current?.select();
      setNews('The link could not be copied. It is selected now, so you can copy it yourself.');
    }
  }
  return (
    <section aria-labelledby="share" className="share">
      <div>
        <h2 id="share" className="section-title">
          Give the client this link
        </h2>
        <p className="section-note">
          Whoever has it can read the offer and sign, so send it only to the client. Parity sends no
          email. The link works until you take the offer back.
        </p>
        <label htmlFor="link">Link for the client</label>
        <input id="link" ref={field} className="share-link" readOnly value={link} />
        <div className="item-actions">
          <Button type="primary" onClick={() => void copy(link)}>
            Copy the link
          </Button>
          <Button href={link} target="_blank" rel="noopener">
            Open in another window
          </Button>
        </div>
        <p role="status" className="share-news">
          {news}
        </p>
      </div>
      <figure className="share-code">
        {/* Drawn in the browser, because the link must not reach another service. */}
        <div aria-hidden>
          <QRCode type="svg" value={link} size={192} color={colors.ink} bgColor={colors.surface} />
        </div>
        <figcaption>QR code with the same link, to scan with a phone</figcaption>
      </figure>
    </section>
  );
}
