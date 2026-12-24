# Hosting ShareTools

1. `cp .env.example .env` and set `BASE_PATH`.
2. `docker compose up -d --build`, then nginx (below).

To update the site: `git pull && docker compose up -d --build`. `npm run build` also makes `out/`, which any static host can serve.

Any change of `PAPERS` or `CONTRIBUTIONS` in `.env` needs `docker compose up -d --build`.

**Papers** (`PAPERS=true`): `web` asks api.zbmath.org once a week, slowly (about ten minutes), and keeps the answer in the volume `db`. `docker compose logs web` says how many results have papers. When the service does not answer, the last lists stay. The look-up is by title: a few papers are beside the point, and results whose title is a formula have none.

## nginx

```
location /sharetools/ {
    proxy_pass http://127.0.0.1:3040;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    client_max_body_size 64k;
}
```

## Turning contributions off

On a server that ran them: `docker compose --profile publish down publisher`, set `CONTRIBUTIONS=false` (or remove the line), `docker compose up -d --build`. The volume `db` keeps every contribution, for the day they come back.

# With contributions

```
visitor ── web ──> database (volume `db`)          reviewer ── web ──> "verified"
                                                                           │
             GitHub <── commit, push ── publisher <────────────────────────┘
                                            └──> the site (volume `site`) ──> web
```

- `web` is public. It has no key and cannot write to the repository or to the site.
- `publisher` has the key and opens no port. For each verified contribution it writes the `data/` files, checks the whole content, commits, pushes, and rebuilds the site. A contribution that no longer fits (the result changed meanwhile) goes back to the reviewers with the reason. A push that fails is tried again. It never forces, and keeps what you push by hand.
- The database is the only copy of contributions that are not published: back up the volume `db`.

## First start

1. In `.env`: `CONTRIBUTIONS=true`, `REVIEWERS=./secrets/reviewers`, `REPO_URL`.
2. Create the reviewers file and the first reviewer. The token is shown once:
   ```
   mkdir -p secrets && touch secrets/reviewers
   docker compose build
   docker compose run --rm --no-deps --user "$(id -u):$(id -g)" -v "$PWD/secrets:/edit" -e REVIEWERS_FILE=/edit/reviewers web node scripts/reviewer.mjs add YOUR_NAME
   docker compose up -d
   ```
3. Create the key of the public repository, and give it only to that repository (GitHub: Settings, Deploy keys, Add, tick **Allow write access**):
   ```
   ssh-keygen -t ed25519 -N "" -C sharetools-publisher -f secrets/deploy_key
   [ "$(id -u)" = 1000 ] && chmod 600 secrets/deploy_key || chmod 644 secrets/deploy_key
   cat secrets/deploy_key.pub
   ```
   The container's user has the number 1000. If you have the same one, SSH refuses a key that others can read (600); otherwise the container must be able to read yours (644). Keep the folder closed: `chmod 700 secrets`.
4. `docker compose --profile publish up -d`, then `docker compose logs -f publisher`: `site built from ...` means it reached the repository.

If the branch is protected, allow this deploy key to bypass the rule, or set `REPO_BRANCH` to another branch and merge it yourself.

`web` trusts the last address of `X-Forwarded-For` for its limits (10 contributions an hour per address): keep its port closed to the internet.

## Reviewing

Open `/fr/review.html` or `/en/review.html` with a token. Check the mathematics, complete the missing language, then **Verify and publish**. The command of step 2 with `remove NAME` instead of `add YOUR_NAME` takes a token away at once.

### Withdrawing

A published contribution can be taken back: under **Published** on the review page, write the reason and press **Withdraw** twice. The publisher then commits `Withdraw ID (contribution N)` with the reason and rebuilds the site. A new result is removed (with the tools only it added); a changed one goes back to the version before the contribution. It is refused, with the list, when other results rest on it (withdraw those first), or when the result was changed again since (withdraw the later change first). Nothing is erased from the database: `/contributions.html` shows it as withdrawn, with the reason and the date. An older database is widened by itself at start.

## For MathsEditor

`graph.json` holds every result and tool and can be read from any site. With contributions on, `POST /api/contributions` (JSON, no account) accepts a contribution from any site too: it only adds to the reviewers' list.
