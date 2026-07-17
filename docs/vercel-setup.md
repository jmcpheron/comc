# Vercel setup

The site is moving from GitHub Pages to a **Vercel hybrid**: the static app
stays free and public, and serverless functions under `web/api/` add the
password-gated, LLM-backed features (starting with **Ask the Abbé** in
roadmap block 2). GitHub Pages keeps deploying in parallel until the cutover
step at the end of that block.

## One-time project setup (~2 minutes, needs the repo owner)

Dashboard route (recommended):

1. Go to [vercel.com/new](https://vercel.com/new) and import `jmcpheron/comc`
   (sign in with GitHub; Hobby plan is fine).
2. **Root Directory**: `web` — this is the important one. Vercel then
   auto-detects Vite (build `npm run build`, output `dist`).
3. **Environment variables**: add `BASE_PATH` = `/` for **Production and
   Preview**. (`web/vite.config.ts` defaults to `/comc/` for GitHub Pages;
   this flips asset URLs to the domain root.)
4. Deploy. Every push to `main` now builds both Pages and Vercel; every PR
   gets a Vercel preview URL.

CLI alternative:

```sh
npx vercel login
npx vercel link --cwd web        # create/link the project, root = web
npx vercel --cwd web --prod --build-env BASE_PATH=/
```

## Parity checklist (first deploy)

On the Vercel URL, confirm against the Pages site:

- [ ] Title page renders with fonts and the table of contents
- [ ] Reader: chapter prose, engravings, contour hotspots, mention highlights
- [ ] Graph: veil pill in the masthead, "world as of Ch. N" caption, entity card
- [ ] Timeline: veiled counts ("N moments lie beyond your bookmark")
- [ ] A shared annotation link (`…/#/read/5?hl=…`) resolves

Nothing needs a rewrite rule: the app uses `HashRouter`, so the browser only
ever requests `/`.

## Environment variables

Two different env files exist — don't mix them up:

- **`pipeline/.env`** (local only, gitignored): `OPENAI_API_KEY` /
  `GRAPHRAG_API_KEY` for the *offline* pipeline. Vercel never sees these.
- **Vercel project env** (Dashboard → Settings → Environment Variables):
  runtime configuration for the deployed site.

| Variable | When | Value |
|---|---|---|
| `BASE_PATH` | now | `/` |
| `OPENAI_API_KEY` | block 2 | key for the Ask endpoint (`gpt-5.6-terra` + query embeddings) |
| `SESSION_SECRET` | block 2 | 32+ random bytes, e.g. `openssl rand -base64 32` |
| `ACCESS_USERS` | block 2 | comma-separated `name:scrypt-hash` entries (below) |
| `ASK_MODEL` | block 2, optional | defaults to `gpt-5.6-terra` |
| `ASK_DAILY_LIMIT` | block 2, optional | questions/person/day, default 40 |

## Issuing and revoking passwords (block 2)

No OAuth, no signup — you mint a password per person:

```sh
cd web && node scripts/hash-password.mjs alice   # prompts for a password
# prints:  alice:s0$<salt>$<hash>
```

Append the printed entry to `ACCESS_USERS` in the Vercel dashboard and
redeploy. **Revoking one person = deleting their entry** and redeploying:
session cookies are HMAC-bound to the credential entry, so that person's
sessions die while everyone else's survive. Revocation latency is one
redeploy (minutes).

Also set a **budget cap on the OpenAI project** (~$50/mo) — that, not the
per-user rate limit, is the real spending backstop (~$0.04/question).

## Local development with functions (block 2)

```sh
cd web && npx vercel dev    # Vite + api/ functions together
```

Plain `npm run dev` keeps working — the frontend treats a failed `/api/me`
as anonymous, so the static views never depend on the functions.

## Cutover and rollback (end of block 2)

1. Make the Vercel URL canonical in the README.
2. Replace the Pages deployment with a stub `index.html` that runs
   `location.replace('https://<vercel-domain>/' + location.hash)` — every old
   shared link, including annotation `#/read/5?hl=…` URLs, keeps resolving.
3. Delete `.github/workflows/deploy.yml` and disable Pages in repo settings.

**Rollback** at any point: revert the workflow deletion (one commit) and
re-enable Pages — the static site has zero Vercel dependencies, and all
`/api` failures degrade to the anonymous/locked state.
