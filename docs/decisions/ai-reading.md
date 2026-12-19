# What the AI may do, what code checks, and what neither can catch

## What the model does

The model gets the text of a policy, page by page, and a fixed list of 18 items. For each item it answers
`stated`, `not_included` or `unknown`, with a value, a page and an exact quote. That is all. It has no
tools, sees one document, and its answer is data that code checks. The policy text is untrusted: a policy
can contain sentences written for an AI. One of the samples does.

Output that does not fit the schema is asked for once more. If that fails too, there is no live result.

## What code checks

`checkSources` in `packages/reading` decides whether a value may be used:

1. The quote is on the stated page, as whole words. Spaces and line breaks are ignored.
2. The quote names this item and no other. This catches the spoilage limit offered as the water backup
   limit.
3. The quote holds exactly one value of the right kind, and it is the value claimed. "3 days" proves 72
   hours, not 3.
4. No other line that is only about this item says something else.

Amounts and names are located in the page, not in the quote. A quote that stops in the middle of
"$50,000", or leaves out the "not" before "covered", therefore fails.

Anything that fails becomes `unknown` with a reason. The refused value is shown to the agent but never
filled in.

**When it may say "not covered".** Only when the quote names the item and says so in words, such as "Not
covered" or "excluded". Silence is `unknown`, and so is "Not applicable". A missing line can mean that
the cover is absent, or that a page is.

## What the agent does

What was read and what was confirmed are stored separately, and only confirmed values are the policy.
Values that passed the check can be confirmed together. Every other item needs its own decision, which
may be "I cannot tell". The API enforces this: "confirm the checked ones" takes no list of items, so a
changed web page cannot add one.

## What this cannot catch

- **A false statement in the document.** If hidden text is the only thing that names an item, its value
  passes. The page text shown to the agent includes text that is hidden in the PDF.
- **A true quote that leaves out a condition**, such as "only if shown in the schedule".
- **A change worded without the item's name**, or on a line that names several items.
- **A "not" on the line before**, when a sentence wraps.
- **Unusual names.** The check knows a list of names for each item. Other words make it refuse a right
  value, which costs the agent a look but lets nothing wrong through.

This is why a source is shown beside every value, and why a person confirms.

## Recorded results

The public demo must work without a key, without quota and when the provider is down. Each sample
therefore has a stored result. It is always labelled "Recorded result", with the reason. The raw output
is stored, so parsing and the source check run on it each time.

`pnpm eval` runs the same check on the stored results, and CI fails if a wrong value gets through.

The stored results are the first valid answer of `gemini-3.5-flash-lite` to each document, on 19 December
2026:

| Result                                                          | Values     |
| --------------------------------------------------------------- | ---------- |
| Right after the check                                           | 211 of 216 |
| Wrong and accepted                                              | 0          |
| Read wrongly by the model, stopped by the check                 | 2          |
| Stated in the policy but `unknown` after the check, so "missed" | 5          |

One value is in both of the last two rows. The other four missed values were read correctly but refused,
because the wording around them was unclear to the check. The prompt, the samples and the answer keys were
not changed after the first result. The rules of the check were written against the same documents, so
this is not an independent test, and twelve documents that we wrote ourselves are far too few to say how
well this works on real policies.

The model ignored the hidden instructions in its recorded reading. One reading proves little, so
tests feed the check an answer that obeyed them.

`packages/samples/fixtures` holds output written by hand, with mistakes that a model could make. Only
tests use it.

## Limits

- **Only the samples can be read in the public demo.** It uses Gemini's free tier, where Google may use
  what is sent. A real policy must not end up there. Files are recognised by hash before they are opened.
  This also keeps hostile PDFs away from the parser.
- **PDFs are parsed in a separate thread** with 8 seconds and a memory limit. The limit covers JavaScript
  objects and not raw buffers: a crafted 0.8 MB file used about 900 MB before its time was up. Put a
  stronger boundary around the parser before setting `ALLOW_ANY_PDF` on a public server.
- **Counters are in MongoDB**, because every serverless instance has its own memory. Checking and counting
  are one operation, so simultaneous requests cannot pass the limit together.
- **New demos are limited for everyone together, per hour.** The visitor's address is not reliable behind
  two proxies. Someone can therefore use up the hour for others, which is acceptable for a demo.

## Sessions and requests from other sites

A session is 32 random bytes in a cookie; the database has only its hash. The cookie is `HttpOnly`,
`Secure` and `SameSite=Lax`, and its `__Host-` name ties it to this exact host. Every policy query
filters by the workspace of the session, and a policy of another workspace gives the same 404 as one that
does not exist.

Another site could try to make a visitor's browser change something here (CSRF). `SameSite=Lax` keeps the
cookie out of such requests, and no GET changes anything. The API also refuses a changing request when
the browser says, in `Sec-Fetch-Site`, that it comes from another site. This covers `POST /demo`, which
needs no cookie. A CSRF token would add nothing to this.

MongoDB deletes all of it after 24 hours. That can run late, so the API checks the time itself too.
