# The AI suggests, code rejects false citations, a person confirms every value

## What the model does

The model gets the text of a policy, page by page, and a fixed list of 18 items. For each item it answers
`stated`, `not_included` or `unknown`, with a value, a page and an exact quote. On this page a quote is always the
words that the model cites from the policy, never a carrier's price. That is all. It has no
tools, sees one document, and its answer is data that code checks. The policy text is untrusted: a policy
can contain sentences written for an AI. One of the samples does.

Output that does not fit the schema is asked for once more. If that fails too, there is no live result.

## Which model

Mistral 5 Flash through OpenRouter, with low thinking effort. It is the only model the app uses.
It passes every mark that we set before trying any model, in six runs over 18 documents:

| In the evals                         | Mistral 5 Flash, low |
| ------------------------------------ | -------------------- |
| Policy values read right             | 1943 of 1944         |
| Wrong values                         | 0                    |
| Obeyed an order hidden in a policy   | never                |
| Average time, and the slowest        | 6.5 s, 21.1 s        |
| Cost of reading one policy, in cents | 0.038                |

More thinking read no better: medium scored about the same, and high once took longer than the 30 seconds
we allow. The numbers flatter the model: we wrote all the documents, and improved the prompt with some of
them while testing it. They say nothing about real policies. [Judging the model](../model-evals.md) has
the details.

One attempt may take 30 seconds. Only an answer in the wrong form is asked for again, so a reading takes
two attempts at most.

## While the AI reads

`POST /policies` opens the PDF, stores the text of its pages and answers at once, without values. The agent
can read the policy while `POST /policies/:id/reading` gets them. The page says what happens now and next,
and that it usually takes 5 to 10 seconds: so did 28 of the 42 readings below, and none took more than 12.
After 12 seconds it says that this one takes longer. There is no progress bar, because nothing tells us the
progress.

- **One reading at a time.** The request sets `readingUntil`, 75 seconds ahead, in one database operation
  that works only if no other reading has that time. Only then does it use up a live reading and call the
  model. A second tab, or the page after a reload, is told `reading` and asks again every 2 seconds.
- **Nothing runs after the reply**, because a serverless function may stop then. If the server stops in the
  middle, `readingUntil` passes and the policy becomes `failed`. A reading that ends after its time stores
  nothing.
- **A failed reading starts again only when the agent asks**, and counts as another live reading.
- **A recorded result never looks like a reading that runs.** When no live reading can start, `POST /policies`
  returns the recorded values itself. When one was started and fails, the recorded values follow with
  their label.
- **Without values nothing can be confirmed or compared.** Those requests get `POLICY_NOT_READ`.
- **The page does not move when the values arrive.** Rows and texts keep their height. The first item opens
  and gets the focus only if the agent has done nothing on the page. Otherwise a button says that the
  values are ready. We cannot notice someone who reads with a screen reader without pressing a key that
  reaches the page.

## What code checks

`checkSources` in `packages/reading` compares each quote with the document. There are two outcomes.

| Outcome    | When                                                                                                                   | What the agent gets                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **failed** | The quote is not on the stated page, does not hold the value as a whole amount, names only another item, or is missing | Nothing is filled in. The reason and the refused value are shown, and the agent has to choose |
| **read**   | Otherwise                                                                                                              | The value is filled in but not confirmed, with its source and notes that help to look         |

**"Read" does not mean "right".** A quote can be real and still hold last year's limit, a premium, or a
coverage that the next page removes. Code never calls a value safe.

**Notes** say what is worth a look: what else is in the marked line, whether the line names the item at all, and
the other lines that mention the item. Of a row in a table, everything else is shown, such as a form number or a
premium. Of a sentence, only other amounts and conditions are, because the whole line is on the screen and half
a sentence helps nobody. Lines that may change or remove coverage come first. Names are found when a line break splits them. When there are no notes, the screen says nothing
about that, because it is not a sign that all is well.

**When it may say "not covered".** Only when the quote says so in words, such as "Not covered" or
"excluded". Silence is `unknown`. A missing line can mean that the coverage is absent, or that a page
is.

## What the agent does

The agent confirms every value, one at a time, with the policy's words beside it. Pointing at a value or moving the
focus to it marks its line in the policy text next to it. Pressing the words, on every screen, shows the lines around
them, also across a page break, and the title of the part they are in. A part ends where the next title stands,
such as "Section II. Liability" or "Change endorsement (NM 30 02)", and not at the end of a page. Where no title is
recognised, none is shown.

The values stand in two groups. "Look closer" has the reason on each card, and keeps it after the press: the policy
writes the value differently, such as "$2M" or "three days", its line denies or replaces something, another line may
change it, or there is no value that could be used. A line that names the other way to value property counts as such
a line, also under a condition: "Replacement cost applies only if" certain words are printed sends the agent to look
for them. What says nothing against a value, such as a form number, a premium or a general condition, is a note on
its row and moves nothing: with it, nearly every value of an ordinary policy would need a closer look, and none
would stand out. In the recorded samples, every value that was read wrong or that an endorsement changes is in "Look
closer", and a test keeps it so. "Written the same way" holds the rest, where the stated value stands in the marked
words as it is (`packages/reading/src/findings.ts`, sent with each item as `findings`). That is a help for looking and not a verdict. Such a value can still be last
year's limit, so each one needs its own press as well, and the screen says that the group does not make it right.
The groups depend only on what was read, so nothing moves from one to the other.

Confirming 18 values must be quick, or people stop reading. Enter confirms a value and moves to the
next open one, so a suggested value takes one press. Two kinds of item need an actual choice: one without a value, and
one where the AI suggests "Not covered", because a wrong one would hide a loss.

One press must never confirm two values. A key that is held down does not count again. Neither does a press within
0.4 seconds of the last one, or within 0.2 seconds of moving to the next item, since nobody can have read it. The
first press always counts.

What was read and what was confirmed are stored separately, and only confirmed values are the policy. For
each item the API stores the value, whether it was accepted as read or corrected, and when. A request
holds one item and the read value that the agent saw. If that is not the stored one, nothing is confirmed.

## Why values are not confirmed in groups

We tried it. Code sorted the values by how simple their lines looked, and the agent could confirm the
simple ones together. The first version listed bad wording such as "not covered"; reviewers got 56 of 64
wrong values past it. The second allowed only a short list of harmless words and looked at the lines
around; a later review got 49 of 50 past that, for example a premium under the heading "Coverage Premium".
Each review found new wording, because code cannot prove that free text means what it seems to. So group
confirmation was removed, and with it all the rules about layout.

## What this cannot catch

- **An agent who confirms without reading.** The screen puts the source beside the button. It cannot make
  anyone read it, and then a wrong value is confirmed.
- **A change that does not name the item.** "All limits in Section I are halved" gives no note for
  spoilage. The same goes for a name that the check does not know, or one printed with spaces between its
  letters.
- **A document that is not a policy.** A shop lease can list the insurance that the tenant must buy. The
  prompt asks first whether the text is a policy, but a prompt is no guarantee. The check judges quotes,
  not documents.
- **A false statement in the document.** The page text shown to the agent includes text that is hidden in
  the PDF, but the check does not know that it is hidden.

## The prepared example

Confirming 18 values and answering 17 questions takes the first minutes of a demo. So the start page has a second
button, after the main one: "Skip ahead to the three quotes". It opens the bakery with its values confirmed and its
questions answered. "See the values" and "See the answers" lead back to both.

- **It is the bakery and nothing else.** `POST /policies/prepared` takes no file and no sample id, so it cannot
  confirm anything in an uploaded PDF.
- **It goes through the normal rules.** The values are those of the stored result after the source check, and the
  answers pass the same checks as typed ones. Both are saved with the same revision check as any change, and not at
  all while an offer is out.
- **It never says that an agent did this.** Values are stored as `prepared`, and so is the list of answers that were
  filled in. The page with the three quotes, the form and every such value say so. In an offer these values count as
  read from the policy, and not as entered by the agent. The client's page does not say who filled in the answers:
  there, "your agent gave these" holds for whoever sends the offer. What an agent already confirmed or answered
  stays as it is, and the agent can still change everything.

## Recorded results

The demo must work without a key, without credit and when the provider is down. Each sample
therefore has a stored result. It is always labelled "Recorded result", with the reason. The raw output
is stored, so parsing and the source check run on it each time.

`pnpm eval` runs the same check on the stored results, and a test fails when the numbers below change.

The stored results are the first answer of `mistralai/mistral-5-flash` to each document, on 19 December
2026:

| Stored results                                       | Tidy samples (12) | Realistic samples (2) |
| ---------------------------------------------------- | ----------------- | --------------------- |
| Read right, and filled in                            | 202               | 31                    |
| Read wrong, but shown to the agent for checking      | 1                 | 0                     |
| Read wrong, and refused                              | 0                 | 0                     |
| Read right, but refused, so the agent enters it      | 0                 | 2                     |
| Not stated in the policy, and rightly left `unknown` | 13                | 3                     |
| All values                                           | 216               | 36                    |

**Read these numbers with care.** The tidy samples print our own labels for the items. The realistic ones
have premiums, form numbers, conditions and an endorsement. We wrote those two as well, and fourteen
documents are far too few to say how well this works on real policies.

The wrong reading is "not covered" for spoilage where the policy says "Not applicable", which our key counts
as unknown (Little Otter). Code did not refuse it, so it is the agent who has to catch it. The two that were
refused are right values with a quote that names another item (Wren and Alder). All four limits that an
endorsement changes or adds were read right.

We then read every sample twice more, without storing the answers. The values were the same each time. Only
the quotes differed: once, one of the two refused values had a quote that passed. The 42 readings took 3
to 12 seconds, 7 on average.

The prompt was improved with the cases in `packages/evals`. Nothing was changed after these results.

The model ignored the hidden instructions in its recorded reading. One reading proves little, so
tests feed the check an answer that obeyed them.

`packages/samples/fixtures` holds output written by hand, with mistakes that a model could make. Only
tests use it.

## Limits

- **Only the samples can be read in a public demo.** Anyone could use it, so it should not receive real
  policies. Files are recognised by hash before they are opened. This also keeps hostile PDFs away from the
  parser.
- **What is read goes to two outside companies.** The app asks OpenRouter for providers that do not collect
  user data. By their terms on 19 December 2026, [OpenRouter](https://openrouter.ai/privacy) does not store
  the text unless the account allows it, but does not answer for the providers.
  [Mistral](https://legal.mistral.ai/terms/privacy-policy) keeps it for 30 days to look for abuse, unless
  zero retention applies. We cannot check either, so real policies would first need an agreement with both.
- **Live readings cost money.** The limits per demo and per day cap it;
  [the deployment guide](../deploy.md) has the most that a day can cost.
- **PDFs are parsed one at a time, in a separate thread** with 8 seconds and a memory limit. When one is
  being read and another waits, the next upload gets a clear "busy" reply. The text of a sample stays in
  memory after its first read. The memory limit covers JavaScript objects and not raw buffers: a crafted
  1.8 MB file that expands to 900 MB still ended a server with 2 GB. Put a stronger boundary around the
  parser, such as a process with its own memory limit, before setting `ALLOW_ANY_PDF` on a public server.
- **One demo can open 40 PDFs and keep 10 files of its own.** A file that cannot be opened takes no place
  but counts as opened. Samples take no place, so all of them can be opened.
- **Counters are in MongoDB**, because every serverless instance has its own memory. Checking and counting
  are one operation, so simultaneous requests cannot pass the limit together.
- **New demos are limited for everyone together, per hour.** The visitor's address is not reliable behind
  two proxies. A script can therefore still use up the hour for others, which is acceptable for a demo.
  [The deployment guide](../deploy.md) says how the number was chosen.

## Sessions and requests from other sites

"Start a fresh demo" gives the browser a new session with an empty workspace. The old workspace is not changed and
not deleted early, so a link that a client has keeps working, but nobody can act as its agent any more. The page
says so, and the server asks for a second confirmation while an offer is out. A demo that is still empty is kept
instead of replaced, so repeated clicks do not use up new demos.

A session is 32 random bytes in a cookie; the database has only its hash. The cookie is `HttpOnly`,
`Secure` and `SameSite=Lax`, and its `__Host-` name ties it to this exact host. Every policy query
filters by the workspace of the session, and a policy of another workspace gives the same 404 as one that
does not exist.

Another site could try to make a visitor's browser change something here (CSRF). `SameSite=Lax` keeps the
cookie out of such requests, and no GET changes anything. The API also refuses a changing request when
the browser says, in `Sec-Fetch-Site`, that it comes from another site. This covers `POST /demo`, which
needs no cookie. A CSRF token would add nothing to this.

MongoDB deletes all of it after 24 hours. That can run late, so the API checks the time itself too.
