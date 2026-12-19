# Parity

A coverage check before switching business insurance. Parity compares a client's current policy with
new quotes and lists the cover that would shrink or disappear, so that nobody switches to a cheaper
policy without knowing what it leaves out.

**Status:** early build. The comparison, the carriers and the rules for binding are written and tested
as plain TypeScript. The API and web app do not use them yet, and policy reading is not built.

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

## Commands

| Command          | What it does                                                         |
| ---------------- | -------------------------------------------------------------------- |
| `pnpm dev`       | Start MongoDB, the API and the web app                               |
| `pnpm lint`      | Check formatting and lint rules                                      |
| `pnpm format`    | Fix formatting                                                       |
| `pnpm typecheck` | Check types                                                          |
| `pnpm test`      | Unit, component and API tests; the API tests start their own MongoDB |
| `pnpm build`     | Build every package                                                  |
| `pnpm test:e2e`  | Browser tests on desktop and phone sizes, with accessibility checks  |
| `pnpm secrets`   | Scan the git history for secrets                                     |

## Layout

```text
apps/web            React app
apps/api            NestJS API
packages/contracts  Zod schemas and types shared by both
packages/coverage   what a policy covers, how two policies differ, when binding is allowed
packages/carriers   carrier definitions, the merged question form, quotes, the demo bakery
packages/ui         theme and shared components
```

[Why code decides what changed](docs/decisions/comparison-and-questions.md) explains the comparison and
how one form serves every carrier.

Deployment is described in [docs/deploy.md](docs/deploy.md).
