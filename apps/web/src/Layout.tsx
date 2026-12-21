import { useState } from 'react';
import { Link, Outlet, useMatch } from 'react-router';

import { Disclaimer } from './Disclaimer';
import { StepsPlace } from './steps-place';

export function Layout() {
  const isStart = useMatch('/') !== null;
  const [place, setPlace] = useState<HTMLElement | null>(null);
  return (
    <div className={isStart ? 'layout layout-start' : 'layout'}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="header">
        <div className="frame">
          <Link to="/" className="wordmark">
            <span className="mark" aria-hidden />
            <span>Parity</span>
          </Link>
          {isStart ? (
            <Link to="/policies/new" className="button button-pill">
              Try the demo
            </Link>
          ) : (
            <div ref={setPlace} className="header-steps" />
          )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="frame">
        <StepsPlace value={place}>
          <Outlet />
        </StepsPlace>
      </main>
      <Disclaimer />
    </div>
  );
}
