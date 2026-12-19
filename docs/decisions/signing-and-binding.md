# How what was signed is exactly what gets bound

## The guarantee

A policy is bound only if the client signed it, gave up each loss one by one, and the same quote, worked
out again at that moment, is still the one they saw. If anything at all differs, nothing is bound.

## How it is enforced

**1. Sending freezes what the client sees.** The server works the review out again, requires that only the
signature is missing, and stores a snapshot in the case document: the business, the PDF's hash, the
carrier, the price and its parts, the day on which the policy starts, what was added to the quote, every item,
every answer on the form, the sentence to agree to, the agent's message, what the client sent back last, and the
time. The client sees this and never live data.

Words are stored too, not only values. For each item: its name, its explanation, the result, both values as
text, what accepting it means, and both reasons. For each answer: the question and the answer as text. The
client's page, the record and its print take all of these from the snapshot, so a release that rewords one
cannot change what a client reads after the offer was sent.

What is **not** in the snapshot, and so not in the fingerprint, is the fixed text around it. It is the same
for every offer:

- headings, buttons, hints and error messages, such as "Today", "Why it matters" and "I accept this"
- sentences that are put together from stored numbers: the price difference at the top, how many items there
  are of a kind, and the remark that the agent entered or asked for a value
- the sentence around the day on which the policy starts, and the notes that this is a demo
- how dates and amounts of money are written, and the order and layout of the page and the record

A release can change these under an offer that is out. It must not move anything there that a client decides
about.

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
the fingerprints and runs `canBind`. If a release changed a rate or any stored wording meanwhile, the agent
is told to take the offer back and send it again. Four parts are not worked out again but taken from the
snapshot: the day on which the policy starts, the time, the agent's message and what the client sent back last. The signature covers them all
the same, because its own fingerprint has to match too.

**Each step is one update.** The offer is part of the case, so sending, signing, taking back and binding are
each one conditional update of one document. Signing raises the revision, so an agent whose page does not
show the signature yet cannot throw it away. If 20 requests bind at the same moment, one matches and the
others return its policy number.

**An offer from an older release is not guessed at.** Each stored offer has the number of its format
(`OFFER_FORMAT`). A release that can no longer read, sign or bind the offers stored before it must raise that
number. The client's link to such an offer then works no more, and the agent can only take it back and send it
again. Nothing is converted, because the client answers exactly what they were shown.

## What the client signs for

The sentence to agree to covers two things: each item that they accepted, if there are any, and the number
of answers about their business. The answers are folded away, so that the page stays short on a phone. They
have their own heading right above the signature, and a button beside the box opens them.

The client also sees when the new policy starts, and is told not to cancel the current one before the new one is
confirmed.

## When the new policy starts

The agent chooses the day when sending. It is a day on the calendar and not a moment, so it reads the same in every
time zone. The page offers today up to 90 days ahead by the agent's own calendar, and fills in tomorrow.

The server does not know where the agent is. So it refuses only a day that is over everywhere on earth, or more than
90 days ahead everywhere. The same rule holds for binding: once the day is over everywhere, nothing can be bound with
it. The agent then takes the offer back and sends it with a later day, which the client signs again.

## After the client sends an offer back

When the agent takes it back, the case keeps what the client refused, their note, and a hash of everything
they could have agreed to. From then on the server refuses to send that same content again, also when other
offers were out in between. The agent has two ways forward:

- Change something that the client reads. Another reason or another first day is enough, even with the same price and
  coverage.
- Write the client an answer, for example when they changed their mind on the phone. It goes out with the
  offer, and the same answer does not work twice.

This holds for every carrier: the agent can answer on any quote, and the next offer carries the answer and the
last refusal, whichever carrier that was about.

The new offer tells the client that they sent the last one back, with their note, and how each item they
refused stands now. Nobody checks whether a new reason or answer is a good one, but the client sees it next
to what they wrote.

## One answer counts

The first answer is stored and every other one is refused. A client with two windows open then sees the
stored answer and, above it, that the one they just gave was not recorded, with the note they wrote. A repeat
of the same answer is what a lost reply looks like, so it says nothing.

## Who can do what

| Who        | Proves it with         | Can                                     |
| ---------- | ---------------------- | --------------------------------------- |
| The agent  | The session cookie     | Send, take back, bind                   |
| The client | The secret in the link | Look at this one offer, sign, send back |

- The secret is 32 random bytes. It comes after the `#` of the address, which browsers never send, and then
  travels in a header. So it is in no path, log or referrer. The database stores only its hash.
- The client's page moves the secret from the address into the memory of the browser tab (`sessionStorage`)
  and cleans the address. So it is not left in the address bar, the history or the foot of a printed page.
  This has a price. An address that the client copies or bookmarks from the open page leads nowhere, and
  after closing the tab they need the link from their agent again. Opening another link in the same tab
  replaces the first one. If the browser blocks this memory, the secret stays in the address.
- The same memory keeps the client's choices, name and note while the page is loaded again, for this exact
  offer only, and drops them after an answer. Whoever can open that tab can read them.
- The agent sees the link once. Only the browser tab that sent the offer remembers it.
- The agent can open the link too, so the page says "The link was opened" and not by whom.
- A link that is wrong, withdrawn or expired always gives the same answer. Only a tab that has shown the
  signature says more: that the offer was withdrawn and nothing is signed.
- After 300 wrong links in an hour, further wrong ones get a short refusal, which the page words like any
  other link that does not work. A link that works is never refused: the limit is for all visitors together,
  so otherwise anyone could lock out every client. Guessing is ruled out by the length of the secret, not by
  the limit.

The client's page is a separate entry of the web app, without the router, the components or the schemas of the
agent's pages. `bundle.test.ts` checks that, its size, and that the explanations of the items are not in it.
If the script does not load, the page says so after 10 seconds. Style rules do that, because the security
policy allows no script inside the file.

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
