import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="intro">
      <title>Page not found | Parity</title>
      <h1>There is no page at this address</h1>
      <p className="lede">
        Check the link, or <Link to="/">go to the start page</Link>.
      </p>
    </section>
  );
}
