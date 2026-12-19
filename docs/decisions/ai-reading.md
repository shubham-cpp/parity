# What the AI may do, what code checks, and what neither can catch

## What the model does

The model gets the text of a policy, page by page, and a fixed list of 18 items. For each item it answers
`stated`, `not_included` or `unknown`, with a value, a page and an exact quote. That is all. It has no
tools, sees one document, and its answer is data that code checks. The policy text is untrusted: a policy
can contain sentences written for an AI. One of the samples does.

Output that does not fit the schema is asked for once more. If that fails too, there is no live result.

## What code checks

`checkSources` in `packages/reading` puts each value in one of three groups.

| Group       | When                                                                                             | What the agent gets                                                         |
| ----------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **checked** | The line is simple, the lines around it are plain, and no other line mentions the item           | May be confirmed together with the other checked values                     |
| **look**    | The quote is real, names the item and holds the value, but something is not simple               | The value is filled in, with the reason and every other line about the item |
| **failed**  | The quote is not on the page, is about another item or does not hold the value, or there is none | Nothing is filled in. The refused value stays visible                       |

**What "simple" means.** Take this item's name and one value out of the line. Only words from a short list
of neutral ones, such as "limit" or "each occurrence", may be left. Any other word, number, percentage or
name makes it a look. The lines around it must rule out a table that was read column by column, a value
printed above its name, and a heading such as "Last year".

**Why a list of allowed words.** The first version listed bad wording, such as "not covered" and
"excluded". Two reviewers then found 56 wrong readings that it accepted, among them "no longer covered"
and "Included: No". There is always one more way to say no. With a list of allowed words, wording that we
did not think of costs the agent a look instead of letting a wrong value through.

The reviewers' texts are a test now (`test-reviews.ts`):

| Reviewers' claims |     | Before: accepted | Before: refused | Now: checked | Now: look | Now: failed |
| ----------------- | --- | ---------------- | --------------- | ------------ | --------- | ----------- |
| Wrong             | 64  | 56               | 8               | 0            | 59        | 5           |
| Right             | 91  | 44               | 47              | 36           | 53        | 2           |

**When it may say "not covered".** Only when the quote says so in words, such as "Not covered" or
"excluded". Silence is `unknown`. A missing line can mean that the cover is absent, or that a page is.

## What the agent does

What was read and what was confirmed are stored separately, and only confirmed values are the policy. For
each value the API stores whether it was confirmed together, individually or as a correction, and when.

Only checked values can be confirmed together. The API enforces this: "confirm the checked ones" takes no
list of items, so a changed web page cannot add one.

## What this cannot catch

- **A change that does not name the item.** "All limits in Section I are halved" changes every limit, and
  the check sees no line about spoilage. The same goes for a name that the check does not know.
- **A document that is not a policy.** A shop lease can list the insurance that the tenant must buy. The
  prompt asks first whether the text is a policy, but a prompt is no guarantee. If the model returns such
  values anyway, the sentences of a lease and a list headed "Insurance the Tenant must carry" need a look.
  A bare list under a heading that a policy could have, such as "Insurance", is checked. A test shows this
  gap. The check judges lines, not documents.
- **A false statement in the document.** If hidden text is the only thing that names an item, its value can
  be checked. The page text shown to the agent includes text that is hidden in the PDF.
- **An agent who confirms without looking.** A look shows the reason and the lines. It cannot make anyone
  read them.

## Recorded results

The public demo must work without a key, without quota and when the provider is down. Each sample
therefore has a stored result. It is always labelled "Recorded result", with the reason. The raw output
is stored, so parsing and the source check run on it each time.

`pnpm eval` runs the same check on the stored results, and CI fails if a wrong value gets through.

The stored results are the first valid answer of `gemini-3.5-flash-lite` to each document, on 19 December
2026:

| Stored results                            | Tidy samples (12) | Realistic samples (2) |
| ----------------------------------------- | ----------------- | --------------------- |
| Values that the policy states, read right | 201 of 202        | 33 of 33              |
| … of these checked / look / failed        | 161 / 40 / 0      | 1 / 30 / 2            |
| Not stated, and rightly left `unknown`    | 13 of 14          | 3 of 3                |
| Read wrongly: checked / look / failed     | 0 / 2 / 0         | 0 / 0 / 0             |

**Read these numbers with care.** The tidy samples print our own labels for the items, and the check knows
those labels. The realistic ones have premiums, form numbers, conditions and an endorsement. There almost
every value needs a look, so the agent saves typing and searching but not checking. We wrote those two as
well, and fourteen documents are far too few to say how well this works on real policies.

The two wrong readings are a medical expenses limit of $25,000 instead of $5,000 (Sunday Press) and
"not covered" for spoilage where the policy is vague (Little Otter). Both values are filled in on the
screen, with a reason to look, so it is the agent who has to catch them. The two that failed are right
values with a quote that leaves out the item's name (Wren and Alder).

**What changed after the first result.** The samples and answer keys did not change. The check was
rewritten, as described above. The prompt got one paragraph, which asks whether the text is a policy at
all, because models read a lease as one. All samples were then read again. The first numbers, for the
twelve tidy samples with the first prompt:

| Tidy samples, 216 values                   | First check | New check, first prompt | New check, final prompt |
| ------------------------------------------ | ----------- | ----------------------- | ----------------------- |
| Right and usable, with rightly `unknown`   | 211         | 214                     | 214                     |
| Wrong and confirmed together               | 0           | 0                       | 0                       |
| Wrong, but filled in with a reason to look | none shown  | 2                       | 2                       |

The first check refused both wrong readings. The new one shows them as a look, which is its price for
refusing fewer right ones.

The model ignored the hidden instructions in its recorded reading. One reading proves little, so
tests feed the check an answer that obeyed them.

`packages/samples/fixtures` holds output written by hand, with mistakes that a model could make. Only
tests use it.

## Limits

- **Only the samples can be read in the public demo.** It uses Gemini's free tier, where Google may use
  what is sent. A real policy must not end up there. Files are recognised by hash before they are opened.
  This also keeps hostile PDFs away from the parser.
- **PDFs are parsed one at a time, in a separate thread** with 8 seconds and a memory limit. When one is
  being read and another waits, the next upload gets a clear "busy" reply. The text of a sample stays in
  memory after its first read. The memory limit covers JavaScript objects and not raw buffers: a crafted
  1.8 MB file that expands to 900 MB still ended a server with 2 GB. Put a stronger boundary around the
  parser, such as a process with its own memory limit, before setting `ALLOW_ANY_PDF` on a public server.
- **One demo has 40 readings and 10 files of its own.** A file that could not be read gives its place back
  but counts as a reading. Samples take no place, so all of them can be opened.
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
