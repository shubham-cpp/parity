import { Link } from 'react-router';
import { PageTitle } from './PageTitle';

export function NotFoundPage() {
  return (
    <section className="intro">
      <title>Page not found | Parity</title>
      <PageTitle className="page-title">There is no page at this address</PageTitle>
      <p className="lede">
        Check the link, or <Link to="/">go to the start page</Link>.
      </p>
    </section>
  );
}
