# Why code decides what changed, and how one form serves every carrier

## Code, not AI, decides differences

AI is useful for reading a policy, because the input is free text. Deciding whether $10,000 is worse
than $50,000 is not that kind of problem, so `compare` in `packages/coverage` is an ordinary function.

- **The same input gives the same answer.** A client signs for a specific list of losses. That list must
  not change because it was worked out twice.
- **Every answer can be explained.** Each finding comes from a catalogue entry and a written rule, such
  as "spoilage matters most when the business keeps perishable stock".
- **It can be tested completely.** Every kind of value is tested in both directions.

The rules that are easy to get wrong:

- `unknown` is never treated as `not_included`. If either side is unknown the result is `unclear`, which
  blocks binding until a person supplies the value. So is a value that cannot be read.
- Only results listed as harmless let a policy be bound. Anything else blocks.
- A lower deductible is better, so a higher one is `reduced`.
- A deductible, waiting period or valuation basis is a _term_ of other covers. If one side has none of
  them, the term is `not_applicable`, so losing spoilage cover is one loss and not two. If a cover is
  there but the term is missing, the term is `unclear`.
- The property deductible and valuation belong to contents, property away from the premises, equipment
  breakdown and water backup. The standard form (ISO BP 00 03) applies its deductible to property loss
  in general. It takes none from business income, and caps what it takes from employee dishonesty.
- "Restored" is not a status anyone can set. Restoring cover means adding an endorsement, quoting again
  and comparing again. If the cover is really back, the loss is no longer in the list.

Findings that block binding come first, then those that matter most to this business. A serious
reduction is therefore listed above a minor loss.

## What a signature covers

The owner signs for one exact review: the carrier, the premium, every finding with both values, and the
reason for each accepted loss. `fingerprint` writes all of that as one string, the signature stores it,
and `canBind` compares it with the review as it is now. Nobody has to remember to raise a version number
when a price or a finding changes.

`canBind` believes the review it is given. When binding, the server must quote and compare again from the
stored policy and answers. An answer that changes neither the premium nor a finding, such as 80 employees
instead of 8, leaves the fingerprint as it was.

An acceptance also records the two values it was given for. If spoilage was accepted at $10,000 and the
quote now says $5,000, the loss is open again.

## Values the agent supplies

A quote may list a cover without its limit. The agent asks the carrier and supplies the value. `quote`
uses it only where the carrier left the item `unknown`, never in place of something the carrier stated,
and lists it under `supplied` so that the source stays visible.

## One form for every carrier

A carrier is one file of plain data in `packages/carriers/src/definitions`: questions, reasons to
decline, cover, endorsements and rating. Carriers that need the same fact use the same question id.

`merge(carriers, answers)` builds the form:

1. For each carrier, take the questions it needs now. A follow-up counts only if that carrier also needs
   the question it follows and the answer calls for it.
2. Ask each id once and note which carriers need it.
3. If one carrier needs a simple answer and another needs a detailed one, ask only the detailed one. The
   simple question says how to work its answer out: 20 trips a week means "yes, staff drive for work".
   The simple one stays when the detailed one is only asked because of it.

An example. Northgale asks "Any stock in a fridge?", Brindlemoor asks "How much is it worth?", and a new
carrier asks the first and then, after a yes, the second.

| Carriers on the form                | Asked     | Why                                                         |
| ----------------------------------- | --------- | ----------------------------------------------------------- |
| Northgale                           | Any?      | Nobody needs the amount.                                    |
| Northgale, the new one              | Any?      | The amount is only wanted after a yes, so "any?" must stay. |
| Northgale, the new one, Brindlemoor | How much? | Brindlemoor always needs it, and $35,000 also means "yes".  |

In the last row Northgale and the new carrier both read "yes" from the amount, so nobody can answer "no"
and also enter $35,000. If two replacements each wait for the other's answer, neither is made.

The form returns only the answers to questions it is asking, plus the ones it worked out. If someone
changes an earlier answer, the follow-up's old answer stays out of the price.

`quote` then prices each carrier separately, using only the answers that carrier needs itself, so a
carrier gives the same quote alone or in a group. It quotes, declines with its reasons, or names the
answers it is still missing. It never guesses.

The web app renders whatever questions it is sent and knows none of them by name, so a new carrier needs
no change there. Carrier definitions stay on the server: `bundle.test.ts` searches the built web app for
them.

To add a carrier, write its definition and add it to `registry.ts`. `register` checks it when the program
starts. For example, a condition must refer to a question listed above it, and a cover must come with its
deductible. `fourth-carrier.test.ts` does this
with a question the others do not have.

## The server stores inputs and decisions, never results

Stored are the confirmed policy, the answers, what the client pays now, and per carrier the endorsements,
supplied values and acceptances. Quotes, findings, prices and what is still open are worked out on every
request. Nothing has to be cleared when an answer or a policy value changes, so nothing can go stale.

- The agent sends the two values they saw with an acceptance. If either has changed since, the server
  refuses it with `VALUES_CHANGED`. If one changes later, the loss is open again.
- What is still open comes from `canBind`, without the rules about the signature.
- Adding an endorsement takes away any other that sets the same item, so the page first shows what else it
  would make worse. Acceptances of the items it sets are dropped.
- Each answer and each decision is written on its own, so two tabs do not undo each other's work. For one
  and the same answer the last write wins.
- The form sends one save at a time, and a reply never replaces something typed after it was sent.
- If one carrier fails, declines or lacks an answer, its own card says so and the others still quote.
- Quotes are listed by carrier name. Listing them by price would suggest that the cheapest is the best.

## Simplifications

- Only businesses that rent all their premises can get a quote. Parity does not compare cover for
  buildings, so an owner could lose it without seeing that. Every carrier asks, and `quote` enforces it.
- Prices come from invented rates. Real rating uses location, building and class codes, and adds taxes.
- Deductibles are simplified. Water backup is compared under the property deductible, and spoilage under
  one of its own. In real policies the endorsement decides, and the cap on the employee dishonesty
  deductible is not compared.
- Each line is rounded to the dollar, so the breakdown always adds up to the premium.
- 18 items are compared. A real policy also has exclusions and conditions that a list of limits cannot
  show, so a list with no losses does not mean that two policies are the same.
