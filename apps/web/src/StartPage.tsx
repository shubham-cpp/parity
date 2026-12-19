import { Link } from 'react-router';
import { PageTitle } from './PageTitle';
import { ServiceStatus } from './ServiceStatus';

export function StartPage() {
  return (
    <>
      <section className="hero">
        <div className="intro">
          <PageTitle>See what a cheaper policy leaves out</PageTitle>
          <p className="lede">
            Parity is a coverage check for business insurance. It compares a client’s current policy
            with new quotes and lists the coverage that would shrink or disappear, before anyone
            switches.
          </p>
          <Link to="/policies/new" className="cta">
            Try the demo
          </Link>
          <p className="cta-note">No account needed. Everything is deleted after 24 hours.</p>
        </div>
        <figure className="gap">
          <div className="gap-now">Coverage now</div>
          <div className="gap-quote">
            <span>New quote</span>
            <span className="gap-missing">Missing</span>
          </div>
        </figure>
      </section>

      <section className="panel" aria-labelledby="plan">
        <h2 id="plan">How a check works</h2>
        <ol className="steps">
          <li>
            <h3>Read the current policy</h3>
            <p>Each value is shown next to the sentence it came from, for an agent to confirm.</p>
          </li>
          <li>
            <h3>Compare it with each quote</h3>
            <p>Fixed, tested rules find every difference. The same input gives the same answer.</p>
          </li>
          <li>
            <h3>Settle every loss</h3>
            <p>Lost coverage is restored, or the business owner accepts it in writing.</p>
          </li>
        </ol>
        <p className="note">
          You play both sides: the agent on this screen, and the business owner on a phone or in
          another window. The last step binds a made-up policy.
        </p>
      </section>

      <ServiceStatus />
    </>
  );
}
