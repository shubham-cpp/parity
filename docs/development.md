# Development

Every tool comes from the Nix dev shell: `nix develop`, or `direnv allow` if you use direnv.

## Commands

| Command            | What it does                                                                 |
| ------------------ | ---------------------------------------------------------------------------- |
| `pnpm dev`         | Start MongoDB, the API and the web app                                       |
| `pnpm lint`        | Check formatting and lint rules                                              |
| `pnpm format`      | Fix formatting                                                               |
| `pnpm typecheck`   | Check types                                                                  |
| `pnpm test`        | Unit, component and API tests; the API tests start their own MongoDB         |
| `pnpm build`       | Build every package                                                          |
| `pnpm test:e2e`    | Browser tests at desktop and phone size, with accessibility checks           |
| `pnpm screenshots` | Make the pictures in the README again                                        |
| `pnpm eval`        | Check the recorded readings against the answer keys; `--live` asks the model |
| `pnpm eval:models` | Judge if the model is good enough ([guide](model-evals.md))                  |
| `pnpm record`      | Read the samples with the model and store the results; takes sample ids      |
| `pnpm samples`     | Make the sample PDFs again                                                   |
| `pnpm secrets`     | Scan the git history for secrets                                             |

## Lint rules and formatting

oxfmt formats the code and oxlint checks it, with type information. The rules start from
`@cloudflare/oxlint-config` and `ai-deslop`, and `oxlint.config.ts` says why each rule that is turned
off does not fit this code. Nothing is turned off in the code itself. A type assertion that cannot be
avoided needs a `// SAFETY:` comment that says why it holds.

The web app is built with React Compiler, so components need no `useMemo`, `useCallback` or `memo` for
speed. The build stops at a component that the compiler cannot compile, because it would otherwise
be left without any memoization. `try` with `finally` is one example; a promise chain does the same.

## Settings and live reading

Nothing has to be set locally. To change a setting, copy `.env.example` to `.env.local`.

Without a key, the samples show their recorded results. With `OPENROUTER_API_KEY` they are read live by
Mistral 5 Flash, which costs a fraction of a cent each. Add `ALLOW_ANY_PDF=true` to read other PDFs. Their text
is sent to OpenRouter and Mistral, so never upload a real policy.

## Ports

| Address                               | What                                    |
| ------------------------------------- | --------------------------------------- |
| <http://127.0.0.1:5173>               | Web app; forwards `/api/*` to the API   |
| <http://127.0.0.1:3000/api/v1/health> | API and database health                 |
| <http://127.0.0.1:3000/api/v1/docs>   | API docs; JSON at `/api/v1/docs-json`   |
| `127.0.0.1:27017`                     | MongoDB, with its data in `.data/mongo` |

The browser tests and `pnpm screenshots` use 4173 to 4175. To work in two checkouts at once, set `E2E_PORT` in
one of them. With `E2E_PORT=4200`, these commands and `pnpm dev` take 4200 for the web app, 4201 for the API and
4202 for MongoDB.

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
