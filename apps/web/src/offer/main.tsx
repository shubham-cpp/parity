import '@parity/ui/styles.css';
import '../app.css';
import { rootCss } from '@parity/ui/tokens';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Disclaimer } from '../Disclaimer';
import { OfferPage } from './OfferPage';

/*
 * The client's page. It has its own entry, so that nothing made for the agent is loaded on a phone with
 * a poor connection: no router, no component library, no schemas.
 */

const root = document.getElementById('root');
if (!root) throw new Error('offer.html has no #root element');

// The secret is after the # of the address, which a browser never sends to any server.
const token = location.hash.slice(1);
// Another link opened in the same tab changes nothing else.
window.addEventListener('hashchange', () => {
  location.reload();
});

createRoot(root).render(
  <StrictMode>
    <style href="parity-theme" precedence="default">
      {rootCss}
    </style>
    <div className="layout">
      <header className="header">
        <span className="wordmark">
          <span className="mark" aria-hidden />
          Parity
        </span>
      </header>
      <main>
        <OfferPage token={token} />
      </main>
      <Disclaimer />
    </div>
  </StrictMode>,
);
