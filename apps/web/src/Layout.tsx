import { Link, Outlet } from 'react-router';
import { Disclaimer } from './Disclaimer';

export function Layout() {
  return (
    <div className="layout">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="header">
        <Link to="/" className="wordmark">
          <span className="mark" aria-hidden />
          Parity
        </Link>
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <Disclaimer />
    </div>
  );
}
