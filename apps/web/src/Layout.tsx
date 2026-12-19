import { Link, Outlet } from 'react-router';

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
      <footer className="footer">
        <p>
          Personal portfolio project. Not affiliated with any insurer or insurance platform.
          Carriers, policies, prices and payments are fictional.
        </p>
      </footer>
    </div>
  );
}
