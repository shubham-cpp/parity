import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { PageTitle } from './PageTitle';

/** Shown while a page's code or data is on its way. */
export function PageLoading() {
  return (
    <p className="page-loading" role="status">
      Loading…
    </p>
  );
}

export function PageMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="intro" role="alert">
      <title>{`${title} | Parity`}</title>
      <PageTitle className="page-title">{title}</PageTitle>
      <div className="lede">{children}</div>
    </section>
  );
}

/** A page that failed to load, most often because a new version was released meanwhile. */
export function PageError() {
  return (
    <PageMessage title="This page did not load">
      <p>
        Reload the page, or <Link to="/">go to the start page</Link>.
      </p>
    </PageMessage>
  );
}
