import './agent.css';
import './new-policy.css';
import './policy.css';
import './questions.css';
import './quotes.css';
import './review.css';
import './offer-page.css';
import { Outlet } from 'react-router';

/** Loads the styles that every page for the agent shares. */
export function AgentArea() {
  return <Outlet />;
}
