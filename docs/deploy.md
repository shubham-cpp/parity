# Deployment

The [live demo](https://parity-coverage.vercel.app) was set up with these steps on 20 December 2026.

Two Vercel projects from this repository, and one MongoDB Atlas cluster. All fit the free plans.

```text
browser ── web project ──┬── static files
                         └── /api/* ── API project ── Atlas
```

The browser only talks to the web project, so cookies stay on one domain.

## 1. Database: MongoDB Atlas

1. Create a free cluster in AWS `us-east-1`. The API runs in Vercel's `iad1`, which is the same area.
2. Add a database user with `readWrite` on the `parity` database only, and a long random password.
3. Under Network Access, allow `0.0.0.0/0`.
4. Copy the `mongodb+srv://` connection string and add the database name: `…mongodb.net/parity`.

**The network trade-off.** Vercel's free plan has no fixed outgoing address, so Atlas cannot be limited
to the API and must accept connections from anywhere. The password is then the only barrier. This is
acceptable here because the database holds only fictional demo data, the user can reach one database,
and traffic is always encrypted. With real data, use a fixed outgoing address or private networking
instead.

A free cluster pauses after 30 days without connections and must be resumed by hand.

## 2. API project

Import the repository in Vercel and set:

| Setting               | Value                                                                 |
| --------------------- | --------------------------------------------------------------------- |
| Root Directory        | `apps/api`                                                            |
| Environment variables | `MONGODB_URI` (secret), and the Corepack variable described in step 4 |

Everything else comes from `apps/api/vercel.json` and `apps/api/tsconfig.json`. Vercel compiles the API itself and
ignores options that a `tsconfig.json` inherits, so that file repeats the ones it needs. Check
`https://<api-project>.vercel.app/api/v1/health`: it should answer
`{"status":"ok","database":"up"}`. After step 5 this works only through the web project's address.

Optional variables:

| Variable                      | Default | What it does                                                                          |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------- |
| `OPENROUTER_API_KEY` (secret) | none    | Reads samples live. Without it, or when it fails, samples show their recorded result. |
| `LIVE_READINGS_PER_DAY`       | 200     | For all visitors, from midnight UTC. It caps the cost, see below.                     |
| `LIVE_READINGS_PER_WORKSPACE` | 5       | For one demo.                                                                         |
| `WORKSPACES_PER_HOUR`         | 240     | New demos, for all visitors. See below.                                               |

Set a limit to 0 to switch it off completely, for example `LIVE_READINGS_PER_DAY=0` to stop live reading.
`ALLOW_ANY_PDF` and `INSECURE_COOKIE` are for local use, and the API refuses to start with them on
Vercel.

**Why 240 new demos an hour.** A demo in which every sample was opened takes about 85 KB, so even 24 hours of 240
such demos (about 490 MB) fit in the 512 MB of Atlas Free before they are deleted.

**What live reading costs.** Reading one policy cost 0.038 cents on average [in our tests](model-evals.md), so 200
a day cost about 8 cents. The worst case is 200 readings that each take two requests, with the longest answer allowed:

| Per day, at most                           | Tokens      | Price per million | Cost      |
| ------------------------------------------ | ----------- | ----------------- | --------- |
| Text in: 400 requests of 2,800 (a sample)  | 1.1 million | $0.105            | $0.12     |
| Text out: 400 requests of 16,000 (our cap) | 6.4 million | $0.30             | $1.92     |
| **Together**                               |             |                   | **$2.04** |

These are OpenRouter's prices on 19 December 2026 for the provider that served us. They are listed with a
discount of 50%, so without it a day could cost $4.08.

Give the key its own credit limit in OpenRouter and leave automatic top-up off. That is the limit that
holds even when the key leaks or prices change. When the credit is used up, samples show their recorded
results.

The first request of a new server instance may wait 5 seconds for the database, and 8 more for its indexes. If the
database does not answer in the first 5, the API says that it is down.

The API makes its own database indexes, including those that delete data after 24 hours. The database user
needs no extra rights for this.

Vercel finds the server by looking for a file named `main`, `app`, `index` or `server` that imports
Nest. Keep `src/main.ts` the only file in `apps/api/src` with one of those names, and keep the
`NestFactory` call inside it. Do not `await` the start at the top level of that file: Vercel replaces `listen` with a function
that never reports back, so the file would never finish loading and every request would hang.

The Swagger page is off on Vercel because its assets are not part of the build there. The OpenAPI
document itself is at `/api/v1/docs-json`.

## 3. Web project

Import the same repository again and set:

| Setting               | Value                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Root Directory        | `apps/web`                                                                                                        |
| Environment variables | `API_ORIGIN`, e.g. `https://<api-project>.vercel.app`, `ORIGIN_SECRET` (secret, see step 5), and the Corepack one |
| Optional              | `SOURCE_URL`, the `https` address of the public code                                                              |

`apps/web/vercel.ts` reads `API_ORIGIN` when the project builds, so redeploy after changing it. The
build stops if it is missing. Use the API's production address: preview addresses are behind Vercel's
login by default, so the web project cannot reach them. Web previews therefore use the production API.

With `SOURCE_URL`, the foot of the pages links to "Source code". Without it there is no link. It is also read when
the project builds.

The security headers, including the Content-Security-Policy, are in `apps/web/security-headers.ts`. The
browser tests run under the same policy and fail if the page breaks it.

`/offer` is the client's page, with its own HTML file. `vercel.ts` has a rule for it.

## 4. Both projects

- Set `ENABLE_EXPERIMENTAL_COREPACK=1` so Vercel uses the pnpm version in `package.json`. Otherwise it
  guesses a version from the lock file.
- Keep "Include source files outside of the Root Directory" on; the shared packages need it.
- Node 24 comes from `engines` in `package.json`.
- The first deployment of a new project goes to production, so add the variables before deploying.
- A project name that is taken gets a suffix in its address. Copy the API's real address from its project page before
  setting `API_ORIGIN`.

## 5. Protection against abuse and cost

**On the Hobby plan without a payment card there is nothing to charge.** When a project goes over a monthly
allowance, Vercel pauses it instead, usually for 30 days. So the risk is a demo that is offline, and these
settings make that unlikely.

| Project | Where in Vercel                  | Setting                                                                           |
| ------- | -------------------------------- | --------------------------------------------------------------------------------- |
| Web     | Firewall → Rules                 | Path starts with `/`: at most 200 requests in 60 seconds per IP address, then 429 |
| Web     | Firewall → Bot Management        | AI Crawlers: Deny                                                                 |
| API     | Firewall → Rules                 | Header `x-origin-secret` does not equal the secret: Deny                          |
| API     | Settings → Functions → Advanced  | Max duration 90 seconds instead of 300. Reading a policy may take 75              |
| Both    | Settings → Deployment Protection | Standard Protection (the default): only the production address is public          |

Firewall changes are live only after Review Changes → Publish. Refused requests do not count towards the allowance.

**The secret.** Without it, anyone could call the API project directly and go around the limit on the web project.
Make it with `openssl rand -hex 32`, set it as `ORIGIN_SECRET` on the web project for Production and Preview,
deploy, and only then publish the rule on the API project. `vercel.ts` adds it to each forwarded call and
replaces whatever a visitor sends under that name. To change it, switch the rule to Log first, so that the
site keeps working until the new value is deployed.

**The limit.** The main path on two devices takes about 130 requests. The browser tests make more than 200 a minute, so
a full run against the live site is refused. Run a few tests at a time.

**The allowances per month** (Hobby, December 2026): 1 million requests, 1 million function calls, 100 GB sent to visitors, 4
hours of active processor time and 360 GB-hours of memory. They are shared by all projects of the account. The Usage
page shows them.

**During an attack:** Firewall → Rules → Enable Attack Mode, on the web project. Every visitor then gets a short browser check.
Never add a system bypass rule: it switches off Vercel's own protection.

**Before moving to Pro,** which charges for use above the plan: under Billing → Spend Management, set an amount and switch
on "Pause production deployments". Without that switch the amount only sends a message.

**Not covered:** one person can still use up the 240 new demos an hour, and others then have to wait for the next hour.

To reproduce a Vercel build locally, link the project and run `pnpm dlx vercel build`.

## Container

The `Dockerfile` is for hosts that run containers. It should build the same API as a plain image. Nothing
local needs it, and the image has not been built yet; a job in the CI workflow will do that.

```sh
docker build --tag parity-api .
docker run --publish 3000:3000 --env MONGODB_URI=… parity-api
```

It listens on every interface. Set `HOST` to listen on one address only.
