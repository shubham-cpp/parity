# Parity

A coverage check before switching business insurance. Parity compares a client's current policy with
new quotes and lists the coverage that would shrink or disappear, so that nobody switches to a cheaper
policy without knowing what it leaves out.

**What works:** the whole path. An agent has a sample policy read by AI, confirms or corrects each value
beside its source, answers one form for three carriers, sees what each quote would change, and resolves
every loss. The business owner opens a link on their phone, decides about each thing they would give up, and
signs or sends it back. Only what was signed can be bound. The payment is a demo step.

> Personal portfolio project. Not affiliated with any insurer or insurance platform. Carriers,
> policies, prices and payments are fictional.

## Quick start

You need [Nix](https://nixos.org/download/) with flakes enabled. It provides Node, pnpm, MongoDB and
the test browsers; nothing is installed globally. Docker is not needed.

```sh
direnv allow        # or: nix develop
pnpm install
pnpm dev
```

Open <http://127.0.0.1:5173>. Ctrl-C stops the web app, API and database together.

| Address                               | What                                    |
| ------------------------------------- | --------------------------------------- |
| <http://127.0.0.1:5173>               | Web app; forwards `/api/*` to the API   |
| <http://127.0.0.1:3000/api/v1/health> | API and database health                 |
| <http://127.0.0.1:3000/api/v1/docs>   | API docs; JSON at `/api/v1/docs-json`   |
| `127.0.0.1:27017`                     | MongoDB, with its data in `.data/mongo` |

No configuration is needed locally. To change a setting, copy `.env.example` to `.env.local`.

Without a key, the samples show their recorded results. With `OPENROUTER_API_KEY` they are read live by
Mistral 5 Flash, which costs a fraction of a cent each. Add `ALLOW_ANY_PDF=true` to read other PDFs. Their
text is sent to OpenRouter and Mistral, so never upload a real policy.

## Commands

| Command            | What it does                                                                 |
| ------------------ | ---------------------------------------------------------------------------- |
| `pnpm dev`         | Start MongoDB, the API and the web app                                       |
| `pnpm lint`        | Check formatting and lint rules                                              |
| `pnpm format`      | Fix formatting                                                               |
| `pnpm typecheck`   | Check types                                                                  |
| `pnpm test`        | Unit, component and API tests; the API tests start their own MongoDB         |
| `pnpm build`       | Build every package                                                          |
| `pnpm test:e2e`    | Browser tests on desktop and phone sizes, with accessibility checks          |
| `pnpm eval`        | Check the recorded readings against the answer keys; `--live` asks the model |
| `pnpm eval:models` | Judge if the model is good enough ([guide](docs/model-evals.md))             |
| `pnpm record`      | Read the samples with the model and store the results; takes sample ids      |
| `pnpm samples`     | Make the sample PDFs again                                                   |
| `pnpm secrets`     | Scan the git history for secrets                                             |

## Layout

```text
apps/web            React app; the client's page is a small one of its own (offer.html)
apps/api            NestJS API
packages/contracts  Zod schemas and types shared by both
packages/coverage   what a policy covers, how two policies differ, when binding is allowed
packages/carriers   carrier definitions, the merged question form, quotes, the demo bakery
packages/reading    PDF text, the model call, and the source check
packages/samples    sample policies, answer keys, recorded readings, the accuracy test
packages/evals      test cases and pass marks for choosing a model
packages/ui         theme and shared components
```

The browser tests use ports 4173 to 4175. To run them or `pnpm dev` in two checkouts at once, set
`E2E_PORT` in one of them: `E2E_PORT=4200` takes 4200 for the web app, 4201 for the API and 4202 for
MongoDB.

[Why code decides what changed](docs/decisions/comparison-and-questions.md) explains the comparison,
how one form serves every carrier, and what the server stores.
[What the AI may do and what code checks](docs/decisions/ai-reading.md) explains policy reading, sessions
and limits.

[How what was signed is exactly what gets bound](docs/decisions/signing-and-binding.md) explains the
offer, the client's link, and what a signature here does not prove.

Deployment is described in [docs/deploy.md](docs/deploy.md).
