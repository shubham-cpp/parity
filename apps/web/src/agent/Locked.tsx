import type { OfferState, Sent } from '@parity/contracts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { FreshDemo } from '../FreshDemo';
import { Note } from '../Note';
import { Locked } from './controls';

const reasons: Record<OfferState, string> = {
  sent: 'An offer is out with the client, so nothing here can be changed. Take it back first.',
  opened: 'An offer is out with the client, so nothing here can be changed. Take it back first.',
  signed: 'The client signed an offer, so nothing here can be changed.',
  sent_back: 'The client sent the offer back. Take it back to change something here.',
  bound: 'The new policy is bound, so nothing here can be changed.',
};

/** Why the agent cannot change anything on this page. The server refuses it in any case. */
export function LockedNote({ policyId, sent }: { policyId: string; sent: Sent }) {
  if (!sent) return null;
  return (
    <Note>
      <p>
        {reasons[sent.state]} <Link to={`/policies/${policyId}/offer`}>Go to the offer</Link>
      </p>
      <FreshDemo className="text-button" isOfferOut={sent.state !== 'bound'} />
    </Note>
  );
}

/** What is inside can be used only while no offer is out. */
export function Lockable({ sent, children }: { sent: Sent; children: ReactNode }) {
  return <Locked value={sent !== null}>{children}</Locked>;
}
