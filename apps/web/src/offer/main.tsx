import '@parity/ui/styles.css';
import '../app.css';
import { rootCss } from '@parity/ui/tokens';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { Disclaimer } from '../Disclaimer';
import { OfferPage } from './OfferPage';
import { takeSecret } from './secret';

/*
 * The client's page. It has its own entry, so that nothing made for the agent is loaded on a phone with
 * a poor connection: no router, no component library, no schemas.
 */

const root = document.getElementById('root');
if (!root) throw new Error('offer.html has no #root element');

const token = takeSecret();
// Another link opened in the same tab changes nothing but the part after the #.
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
        <div className="frame">
          <span className="wordmark">
            <span className="mark" aria-hidden />
            Parity
          </span>
        </div>
      </header>
      <main className="frame">
        <OfferPage token={token} />
      </main>
      <Disclaimer />
    </div>
  </StrictMode>,
);
