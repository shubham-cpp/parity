# How what was signed is exactly what gets bound

## The guarantee

A policy is bound only if the client signed it, gave up each loss one by one, and the same quote, worked
out again at that moment, is still the one they saw. If anything at all differs, nothing is bound.

## How it is enforced

**1. Sending freezes what the client sees.** The server works the review out again, requires that only the
signature is missing, and stores a snapshot in the case document: the business, the PDF's hash, the
carrier, the price and its parts, every item with both values and who supplied them, the reasons, every
answer on the form, the sentence to agree to, and the time. The client sees this and never live data.

**2. One fingerprint stands for all of it.** It is a SHA-256 hash of the whole snapshot, made in
`apps/api/src/offers/snapshot.ts` and nowhere else. A field that is added later is covered without
anybody remembering it. An answer that changes no price counts too, such as 80 employees instead of 8.

**3. The case is locked while an offer is out.** `Cases.change`, which every change of the policy, the answers
and the decisions goes through, refuses. Taking the offer back unlocks it and ends the link and any
signature. After binding, both are refused forever.

**4. Signing names what was seen.** The request carries the fingerprint and the list of accepted items, and
the server compares both with the snapshot. The same signature again changes nothing, so a lost reply does
no harm. A different one is refused.

**5. Binding works everything out again** from the stored policy and answers, with today's rules. It compares
the fingerprints and runs `canBind`. If a release changed a rate or a wording meanwhile, the agent is told to
take the offer back and send it again.

**Each step is one update.** The offer is part of the case, so sending, signing, taking back and binding are
each one conditional update of one document. Signing raises the revision, so an agent whose page does not
show the signature yet cannot throw it away. If 20 requests bind at the same moment, one matches and the
others return its policy number.

## Who can do what

| Who        | Proves it with         | Can                                     |
| ---------- | ---------------------- | --------------------------------------- |
| The agent  | The session cookie     | Send, take back, bind                   |
| The client | The secret in the link | Look at this one offer, sign, send back |

- The secret is 32 random bytes. It comes after the `#` of the address, which browsers never send, and then
  travels in a header. So it is in no path, log or referrer. The database stores only its hash.
- The agent sees the link once. Only the browser tab that sent the offer remembers it.
- A link that is wrong, withdrawn or expired always gives the same answer.
- After 300 wrong links in an hour, further wrong ones get a short refusal. A link that works is never
  refused: the limit is for all visitors together, so otherwise anyone could lock out every client. Guessing
  is ruled out by the length of the secret, not by the limit.

The client's page is a separate entry of the web app, without the router, the components or the schemas of the
agent's pages. `bundle.test.ts` checks that, and its size.

## What it does not prove

- **Who typed the name.** Whoever has the link can sign. The agent made the link and could open it too. A real
  product needs to check the person, for example with a code sent to a known phone number, and to record it.
- **That the client understood or read it.** The page makes them decide about every loss separately. It cannot
  do more.
- **That nobody changed the database.** The snapshot and the signature are stored side by side, so someone who
  can write there can change both. A signed copy outside would show that.
- **That a carrier agrees.** The carriers are invented and the payment is a button. Nothing here is an insurance
  policy or a legal signature.

## Deleted after 24 hours

The offer, the signature and the policy are deleted with the demo, and both sides are told when. A real product
must do the opposite: keep what was signed, unchanged, for as long as the law asks.
