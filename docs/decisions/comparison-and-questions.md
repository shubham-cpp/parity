# Why code decides what changed, and how one form serves every carrier

## Code, not AI, decides differences

AI is useful for reading a policy, because the input is free text. Deciding whether $10,000 is worse
than $50,000 is not that kind of problem, so `compare` in `packages/coverage` is an ordinary function.

- **The same input gives the same answer.** A client signs for a specific list of losses. That list must
  not change because it was worked out twice.
- **Every answer can be explained.** Each finding comes from a catalogue entry and a written rule, such
  as "spoilage matters most when the business keeps perishable inventory".
- **It can be tested completely.** Every kind of value is tested in both directions.

The rules that are easy to get wrong:

- `unknown` is never treated as `not_included`. If either side is unknown the result is `unclear`, which
  blocks binding. So is a value that cannot be read. The next section says how it is resolved.
- Only results listed as harmless let a policy be bound. Anything else blocks.
- A lower deductible is better, so a higher one is `reduced`.
- A deductible, waiting period or valuation basis is a _term_ of other coverages. If one side has none of
  them, the term is `not_applicable`, so losing spoilage coverage is one loss and not two. If a coverage
  is there but the term is missing, the term is `unclear`, and nobody can enter "not covered" for it.
- The property deductible and valuation belong to business personal property, property away from the
  premises, equipment breakdown and water backup. The standard form (ISO BP 00 03) applies its deductible to property loss
  in general. It takes none from business income, and caps what it takes from employee dishonesty.
- "Restored" is not a status anyone can set. Restoring coverage means adding an endorsement, quoting
  again and comparing again. If the coverage is really back, the loss is no longer in the list.

Findings that block binding come first, then those that matter most to this business. A serious
reduction is therefore listed above a minor loss.

Water backup is never of low importance: without a basement, floor drains still back up at ground level.

## When a value is unknown

| Who does not say it | What resolves it                                                                        |
| ------------------- | --------------------------------------------------------------------------------------- |
| The new quote       | The agent asks the carrier and supplies the value. It cannot be accepted.               |
| The current policy  | The agent enters what the insurer says on the policy, or the client accepts in writing. |

Many real policies leave something out, such as the waiting period. If only a value could resolve that,
agents would have to invent one. So the client may accept it, with a reason, and acknowledges it like a
loss. The item stays `unclear` on every page, because nobody knows whether the client loses something.

## What an acceptance covers

An acceptance stores the whole finding it was given for: both values, how much the loss matters, and why.
It counts only while all of that is still the same. If water backup was accepted and the client then says
that inventory is kept below ground, the loss is open again.

What the client's signature covers is described in [signing and binding](signing-and-binding.md).

## Values the agent supplies

A quote may list a coverage without its limit. The agent asks the carrier and supplies the value.
`quote` uses it only where the carrier left the item `unknown`, never in place of something the carrier
stated, and lists it under `supplied` so that the source stays visible.

The carrier said it about one set of answers, so the value is stored with the answers that this carrier
got. When one of them changes, the item is unclear again, and the old value is offered to be confirmed.
An added endorsement does not change what the carrier was asked, so it keeps the value.

## One form for every carrier

A carrier is one file of plain data in `packages/carriers/src/definitions`: questions, reasons to
decline, coverage, endorsements and rating. Carriers that need the same fact use the same question id.

`merge(carriers, answers)` builds the form:

1. For each carrier, take the questions it needs now. A follow-up counts only if that carrier also needs
   the question it follows and the answer calls for it.
2. Ask each id once and note which carriers need it.
3. If one carrier needs a simple answer and another needs a detailed one, ask only the detailed one. The
   simple question says how to work its answer out: 20 trips a week means "yes, employees drive for work".
   The simple one stays when the detailed one is only asked because of it.

Each question names its chapter, such as "Food and kitchen", and each follow-up says why it is asked. The types require
both, and the page shows one chapter at a time with the follow-up under the question that brought it up. The cards on top show what each
carrier still needs. They say "All answered" and not "Can quote", because a carrier can still decline.

An example. Northgale asks "Anything in a refrigerator?", Brindlemoor asks "How much is it worth?", and a new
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
starts. For example, a condition must refer to a question listed above it, and a coverage must come with its
deductible. `fourth-carrier.test.ts` does this with a question the others do not have.

## The server stores inputs and decisions, not results

Stored are the confirmed policy, the answers, what the client pays now, and per carrier the endorsements,
supplied values and acceptances. Quotes, findings, prices and what is still open are worked out on every
request, so no result can go stale. The one exception is an offer that is out with the client, which is frozen
on purpose.

- What is still open comes from `canBind`, without the rules about the signature.
- Adding an endorsement takes away any other that sets the same item, so the page first shows what else it
  would make worse.
- If one carrier fails, declines or lacks an answer, its own card says so and the others still quote.
- Quotes are listed by carrier name. Listing them by price would suggest that the cheapest is the best.

## One case, one revision

The policy values, the answers and the decisions about every quote are one MongoDB document with a
`revision`. Every change names the revision that the page showed (`?revision=7`). The update looks for that
revision and raises it by one, in a single step:

```text
findOneAndUpdate({ _id, workspaceId, revision: 7 }, { $set: { …, revision: 8 } })
```

If the document has moved on, nothing matches and the reply is 409 `CASE_CHANGED`. So nobody decides about
values that are no longer true, whether the request is late, sent twice or from an old window. With
separate documents, each check could pass just before another request changed what it had checked.

- **Decisions that no longer hold are deleted** in the same update. Otherwise an old acceptance would come
  back when the old value does. While a question has no answer there is no quote to check them against, so
  they wait, and are checked once there is one.
- **After a 409 the page loads the true state**, keeps what was typed and shows what changed. Only the agent
  can send it again.
- **The form never competes with itself.** It sends one save at a time, with the revision that the last
  reply returned. When a reply is lost, it loads the stored answers before it sends anything else.
- **Unrelated changes conflict too**, such as two people working on two carriers. They see a message and
  press again. One rule for everything is worth that.
- **The offer is in the same document**, so signing and binding are one update each as well.

A release that changes a carrier's rules does not raise the revision. Quotes are still worked out with the
new rules on every request, and a decision that no longer fits does not count. Binding compares with what was
signed, so it stops.

## What the checks cannot do

A person can confirm values without reading them. The page asks for an explicit choice where a wrong
click would hide a loss: when a value is unknown, and when the suggestion is "Not covered". Elsewhere,
pressing Enter again and again confirms one value after another. Only presses too quick to be meant are ignored,
because a longer delay would annoy the people who do read.
For the same reason, a written reason has a minimum length, but nobody checks that it is a good one.

## Simplifications

- Only businesses that rent all their premises can get a quote. Parity does not compare coverage
  for buildings, so an owner could lose it without seeing that. Every carrier asks, and `quote` enforces it.
- Prices come from invented rates. Real rating uses location, building and class codes, and adds taxes.
- Deductibles are simplified. Water backup is compared under the property deductible, and spoilage under
  one of its own. In real policies the endorsement decides, and the cap on the employee dishonesty
  deductible is not compared.
- Each line is rounded to the dollar, so the breakdown always adds up to the premium.
- 18 items are compared. A real policy also has exclusions and conditions that a list of limits cannot
  show, so a list with no losses does not mean that two policies are the same.
