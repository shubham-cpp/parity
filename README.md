# Parity

**See what a cheaper business insurance policy leaves out, before switching.**

A new quote can cost less because it covers less, and that is easy to miss. One quote for the fictional bakery
in this demo is $900 a year cheaper. It also drops the $25,000 for water backup and cuts spoilage from $50,000
to $10,000. The owner might find out only when a drain backs up.

Parity compares the policy a business has with the new quotes and lists every coverage that would shrink or
disappear. The agent has to restore each one or ask the client to accept it. The client decides on their phone,
and only what they signed can be bound.

**Live demo:** [parity-coverage.vercel.app](https://parity-coverage.vercel.app). "Skip ahead to the three quotes" on
the start page opens the screen below at once.

![Three quotes for the bakery, each with what it costs and what it leaves out](docs/images/quotes.png)

|                             The agent confirms each value beside its source                             |                       The client decides on a phone                       |
| :-----------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------: |
| <img src="docs/images/values.png" width="560" alt="Policy values, each beside the words of the policy"> | <img src="docs/images/client.png" width="240" alt="The offer on a phone"> |

## How it works

```text
policy PDF ─▶ AI suggests 18 values ─▶ code checks each cited line ─▶ the agent confirms every value
                                                                                   │
     signed offer ◀── the client decides ◀── code lists every loss ◀── one form, three quotes
          │
          └─▶ code works it all out again ─▶ bound only if nothing differs
```

React and Vite, NestJS, MongoDB, Zod schemas shared by both sides, TypeScript throughout.

## Key decisions

- **AI reads, code decides.** The model only suggests values, and cites the line of the policy for each. Tested code
  compares the policies. [What the AI may do](docs/decisions/ai-reading.md)
- **"Unknown" never means "not covered".** It stops the policy from being bound until someone resolves it.
- **One form for every carrier.** A carrier is one file of data, and a question that several of them ask is
  asked once. [Comparison and questions](docs/decisions/comparison-and-questions.md)
- **What was signed is exactly what gets bound.** The offer is frozen with a fingerprint, and binding works the
  quote out again. [Signing and binding](docs/decisions/signing-and-binding.md)

## Not real, and not proved

- This is a personal portfolio project, not affiliated with any insurer or insurance platform. Carriers,
  policies, prices and payments are invented.
- The AI was tested only on documents that we wrote. The [results](docs/decisions/ai-reading.md#recorded-results)
  say nothing about real policies.
- The signature does not prove who typed the name, and it is not a legal signature.
- The live demo runs on free plans, without monitoring or backups. The [deployment guide](docs/deploy.md) has the
  limits.

## Quick start

You need [Nix](https://nixos.org/download/) with flakes enabled. It provides Node, pnpm, MongoDB and the test
browser. Nothing is installed globally, and Docker is not needed.

```sh
nix develop
pnpm install
pnpm dev
```

Open <http://127.0.0.1:5173>. Ctrl-C stops everything. Without an AI key the samples show their recorded results;
[development](docs/development.md) explains live reading, the other commands and the ports, and
[design](docs/design.md) what the colours and styles are for.

## Tests

```sh
pnpm lint && pnpm typecheck && pnpm test   # rules, API with a real MongoDB, components
pnpm eval                                  # the recorded AI readings against their answer keys
pnpm test:e2e                              # the whole path in a browser, at desktop and phone size
```

The browser tests also check accessibility with axe, the path by keyboard alone, and the security policy.
