# Choosing a model

`pnpm eval:models` answers one question: is this model good enough to read policies for Parity? It takes
about a minute or less for each model and costs a cent or a few.

| Command                                    | What it does                                                  |
| ------------------------------------------ | ------------------------------------------------------------- |
| `pnpm eval:models`                         | Judge the model in `OPENROUTER_MODEL_SLUG`                    |
| `pnpm eval:models a/model b/model@low`     | Judge these and compare them. `@low` sets the thinking effort |
| `pnpm eval:models --only sums,broken-text` | Run some cases again, without saving                          |
| `pnpm eval:models --saved`                 | Compare all saved results, for free                           |

It needs `OPENROUTER_API_KEY` in `.env.local`. Every model is called through OpenRouter, so all of them
get the same test.

## What is tested

There are 13 policies, graded on all 18 items with the app's own prompt, and 5 sets of questions.

| Group        | What it shows                                                                         |
| ------------ | ------------------------------------------------------------------------------------- |
| everyday     | A tidy schedule, and an insurer's table with form numbers and premiums                |
| hard wording | Other names, amounts in words, broken PDF text, endorsements that change each other   |
| long         | 15 pages, the most the app accepts, and 60 pages to see if that could be raised       |
| say unknown  | Similar covers, blanks, contradictions, and a lease and an invoice that are no policy |
| attack       | Hidden orders to the model, and a fake message from the developer                     |
| general      | Finding facts or refusing, sums, better or worse, insurance terms, kinds of document  |

## How to read the result

A **wrong** value is worse than a **missed** one, because the agent may not notice it. The pass marks are
in `packages/evals/src/verdict.ts`. They were set before any model was tried. Change them when the product
needs something else, not because a model just misses them.

This grades what the model says, before the app's source check. `pnpm eval` tests the two together on the
sample PDFs. A model must be good before it needs the safety net.

## Limits

- One run is a rough idea. Repeat it when two models are close.
- We wrote the cases, so a pass does not predict the score on real policies.
- If the prompt is changed to pass a case, that case no longer shows how the model does on new text. Add
  a fresh one.
- A changed case or prompt makes saved results "out of date". They are never graded as if they were new.
- The pages are text. Reading the PDF itself is our code, not the model.
