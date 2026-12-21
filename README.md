# Parity

**See what a cheaper business insurance policy leaves out, before switching.**

**Try it:** [parity-coverage.vercel.app](https://parity-coverage.vercel.app). "Skip ahead to the three quotes" opens
the screen below.

![Three quotes for the bakery, each with what it costs and what it leaves out](docs/images/quotes.png)

## The problem

A new quote is often cheaper because it covers less. In the demo, one quote for a bakery saves $900 a year but
drops water backup and cuts spoilage from $50,000 to $10,000. Nobody notices until a drain backs up.

## What Parity does

1. **The agent uploads the current policy.** An AI suggests 18 values and cites the line of the policy for each.
2. **The agent confirms each value** beside its source. Code rejects any citation that is not in the policy.
3. **One form serves every carrier.** A question that several carriers ask is asked once.
4. **Code lists every loss** in each quote. The agent restores it or asks the client to accept it.
5. **The client decides on a phone.** Only the offer they signed can be bound.

|                             The agent confirms each value beside its source                             |                       The client decides on a phone                       |
| :-----------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------: |
| <img src="docs/images/values.png" width="560" alt="Policy values, each beside the words of the policy"> | <img src="docs/images/client.png" width="240" alt="The offer on a phone"> |

## Options we considered

| Question                         | We chose                                                     | Instead of                              | Why                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------ | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Who compares policies?           | Plain, tested code                                           | Asking the AI                           | A client signs a list of losses, so the same input must give the same list every time.                                                 |
| How are values confirmed?        | One by one                                                   | Confirming the "simple" ones in a group | We built it twice. Reviewers still slipped 49 of 50 wrong values past the second version.                                              |
| What does "unknown" mean?        | It blocks binding until someone resolves it                  | Treating it as "not covered"            | A guess in either direction could leave a client without cover.                                                                        |
| How do carriers ask questions?   | One merged form, carriers defined as data                    | A separate form per carrier             | Agents would type the same answer three times.                                                                                         |
| What gets bound?                 | The signed offer, frozen and worked out again before binding | The live quote                          | If anything changed after signing, nothing is bound.                                                                                   |
| How hard should the model think? | Mistral 5 Flash, low thinking                                | Medium or high thinking                 | 1943 of 1944 values right in our tests, at 0.038 cents a policy. More thinking was no better, and high could pass our 30-second limit. |
| Which components?                | Native controls on our own design tokens                     | Ant Design                              | First load went from 238–294 kB to 117–131 kB (gzipped).                                                                               |
| Where does it run?               | Vercel and MongoDB Atlas, free plans                         | AWS                                     | Free to run. The site limits requests per IP, and the API limits AI readings per demo and per day.                                     |

The reasoning is written up in [AI reading](docs/decisions/ai-reading.md),
[comparison and questions](docs/decisions/comparison-and-questions.md) and
[signing and binding](docs/decisions/signing-and-binding.md).

## Stack

React and Vite, NestJS, MongoDB, TypeScript throughout, in a pnpm and Turborepo mono-repo. Zod checks
everything the server receives and everything the AI returns.

## Run it

You need [Nix](https://nixos.org/download/) with flakes. It provides Node, pnpm, MongoDB and the test browser.

```sh
nix develop
pnpm install
pnpm dev        # http://127.0.0.1:5173
```

Without an AI key the samples show their recorded readings. [Development](docs/development.md) covers the rest.

```sh
pnpm lint && pnpm typecheck && pnpm test   # rules, API against a real MongoDB, components
pnpm eval                                  # recorded AI readings against their answer keys
pnpm test:e2e                              # the whole path in a browser, at desktop and phone size, with axe
```

## Not real

A personal portfolio project, not affiliated with any insurer or insurance platform. Carriers, policies,
prices and payments are invented, and the AI was tested only on documents we wrote. The signature is not a
legal one. The demo runs on free plans without backups; see [deployment](docs/deploy.md).

## Licence

[MIT + NO CLAUDE (MITNC-1.0)](LICENSE).
