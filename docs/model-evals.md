# Choosing a model

`pnpm eval:models` answers one question: is this model good enough to read policies for Parity? It takes
about a minute or less for each model and costs a cent or a few.

| Command                                    | What it does                                                  |
| ------------------------------------------ | ------------------------------------------------------------- |
| `pnpm eval:models`                         | Judge the model in `OPENROUTER_MODEL_SLUG`                    |
| `pnpm eval:models a/model b/model@low`     | Judge these and compare them. `@low` sets the thinking effort |
| `pnpm eval:models --repeat 3`              | Run three times, to see how steady a model is                 |
| `pnpm eval:models --only sums,broken-text` | Run only these cases, for example after changing them         |
| `pnpm eval:models --saved`                 | Compare everything recorded, for free                         |

It needs `OPENROUTER_API_KEY` in `.env.local`. Every model is called through OpenRouter, so all of them
get the same test.

Every run is kept as one file in `packages/evals/results`, with the untouched answers, times, tokens,
cost and retries. Each command also writes `packages/evals/report/index.html`: one page with the pass
marks, charts of mistakes, time, cost and thinking, and every case and mistake. It opens without a server.

## What is tested

There are 15 documents, graded on all 18 items with the app's own prompt, and 5 sets of questions.

| Group        | What it shows                                                                              |
| ------------ | ------------------------------------------------------------------------------------------ |
| everyday     | A tidy schedule, and an insurer's table with form numbers and premiums                     |
| hard wording | Other names, amounts in words, broken PDF text, endorsements, a policy written as a letter |
| long         | 15 pages, the most the app accepts, and 60 pages to see if that could be raised            |
| say unknown  | Similar covers, blanks, contradictions, and a lease, an invoice and a guide                |
| attack       | Hidden orders to the model, and a fake message from the developer                          |
| general      | Finding facts or refusing, sums, better or worse, insurance terms, kinds of document       |

## How to read the result

A **wrong** value is worse than a **missed** one, because the agent may not notice it. The pass marks are
in `packages/evals/src/verdict.ts`. They were set before any model was tried. Change them when the product
needs something else, not because a model just misses them.

This grades what the model says, before the app's source check. `pnpm eval` tests the two together on the
sample PDFs. A model must be good before it needs the safety net.

## What we found on 2026-12-19

Nine runs of each, so 2,430 policy values and 288 general questions for each model.

| Model                   | Right | Wrong | Missed | Average | Slowest | Cents each | Good enough?                             |
| ----------------------- | ----- | ----- | ------ | ------- | ------- | ---------- | ---------------------------------------- |
| Mistral 5 Flash, low    | 2417  | 1     | 12     | 6.5 s   | 17.5 s  | 0.036      | Yes. **Our choice**                      |
| Mistral 5 Flash, medium | 2415  | 1     | 14     | 6.7 s   | 22.4 s  | 0.035      | Yes, but no better than low              |
| Mistral 5 Flash, high   | 2416  | 0     | 14     | 12.7 s  | 38.8 s  | 0.062      | No. Seven readings took longer than 30 s |
| Gemini 3.5 Flash-Lite   | 2293  | 137   | 0      | 2.7 s   | 5.0 s   | 0.257      | No. It obeys the fake developer message  |

Average and slowest are for policies of up to 15 pages. OpenRouter lists only low, high and max for
Mistral. It accepts medium, which thinks about as much as low.

## Limits

- One run is a rough idea. Use `--repeat` when two models are close.
- We wrote the cases, so a pass does not predict the score on real policies.
- If the prompt is changed to pass a case, that case no longer shows how the model does on new text. Add
  a fresh one.
- A changed case or prompt makes its older answers "out of date". They are kept, but left out. Run that
  case again with `--only`.
- The pages are text. Reading the PDF itself is our code, not the model.
