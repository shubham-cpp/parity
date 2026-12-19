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
  blocks binding until a person supplies the value.
- A lower deductible is better, so a higher one is `reduced`.
- A deductible, waiting period or valuation basis is a _term_ of another cover. If that cover is absent
  on either side, its terms are not compared, so losing spoilage cover is one loss and not two. If the
  cover is there but the term is missing, the term is `unclear`.
- "Restored" is not a status anyone can set. Restoring cover means adding an endorsement, quoting again
  and comparing again. If the cover is really back, the loss is no longer in the list.

Findings that block binding come first, then those that matter most to this business. A serious
reduction is therefore listed above a minor loss.

## One form for every carrier

A carrier is one file of plain data in `packages/carriers/src/definitions`: questions, reasons to
decline, cover, endorsements and rating. Carriers that need the same fact use the same question id.

`merge(carriers, answers)` builds the form:

1. Start with the questions that have no condition. Ask each id once and note which carriers need it.
2. If one carrier needs a simple answer and another needs a detailed one, ask only the detailed one. The
   simple question says how to work its answer out: 20 trips a week means "yes, staff drive for work".
3. Look at the answers. If they make another question relevant, add it and repeat until nothing changes.

The form returns only the answers to questions it is asking, plus the ones it worked out. If someone
changes an earlier answer, the follow-up's old answer stays out of the price.

`quote` then prices each carrier separately. A carrier quotes, declines with its reasons, or names the
answers it is still missing. It never guesses.

To add a carrier, write its definition and add it to `registry.ts`. `fourth-carrier.test.ts` does this
with a question the others do not have.

## Simplifications

- Prices come from invented rates. Real rating uses location, building and class codes, and adds taxes.
- Each line is rounded to the dollar, so the breakdown always adds up to the premium.
- 18 items are compared. A real policy also has exclusions and conditions that a list of limits cannot
  show, so a list with no losses does not mean that two policies are the same.
