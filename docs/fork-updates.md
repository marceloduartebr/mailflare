# Keeping this fork up to date

This repository is Marcelo's install of [hieunc229/mailflare](https://github.com/hieunc229/mailflare). It differs from upstream on purpose:

- `wrangler.jsonc`: no `database_id`, a `custom_domain` route for `mail.mdapps.com.br`, `APP_URL`, `workers_dev` and `preview_urls` off.
- `worker.ts` and `wrangler.jsonc`: one `*/5` cron trigger instead of two (Workers Free allows 5 cron triggers per account).
- `.github/`: this fork's own update workflow and this guide.

## Why not the admin "Update Mailflare" button

Mailflare's built-in updater (the **Application update** card on `/admin`) does not fit this install:

- **Release channel**: upstream publishes no GitHub releases, so it never finds an update.
- **Commit channel**: it compares across repositories, which GitHub only allows inside one fork network. This repo was made by the Cloudflare Deploy button, not GitHub's Fork button, so the check fails.
- **Its workflow replaces the whole file tree** with upstream's, which would undo the changes listed above.

So leave `GITHUB_UPDATE_TOKEN` and `GITHUB_UPDATE_REPO` unset on the Worker. Only the **Auto-update** switch on that card is used (step 3 below).

## How updates work here

1. Every day at 06:17 (Brasília), `.github/workflows/deploy-update.yml` merges upstream `main` into this repo's `main` with git. Git keeps this fork's changes; if upstream changed the same lines, the run stops, pushes nothing, and lists the files in its summary.
2. It runs the tests and a build, then opens (or refreshes) a pull request **"Update Mailflare from upstream …"** listing the upstream commits and any new database migrations.
3. You merge the pull request with **Create a merge commit**. Cloudflare Workers Builds deploys `main`.
4. Within 5 minutes of the deploy, Auto-update applies the pending D1 migrations. (Or apply them yourself with **Update database** on `/admin`.)

> **Always use "Create a merge commit"** on update pull requests, never "Squash and merge" or "Rebase and merge". The merge commit is what tells git which upstream commits are already in. Squashing loses that and the next update conflicts everywhere.

## One-time setup

### 1. Create the GitHub token

1. Open <https://github.com/settings/personal-access-tokens/new> (fine-grained token).
2. Name: `mailflare-update`. Expiration: up to 1 year (put a reminder in your calendar).
3. Repository access: **Only select repositories** → `marceloduartebr/mailflare`.
4. Repository permissions:

   | Permission | Access | Why |
   | --- | --- | --- |
   | Contents | Read and write | Push the update branch |
   | Pull requests | Read and write | Open the update pull request |
   | Workflows | Read and write | Upstream commits touch `.github/workflows`; GitHub refuses to push them without this |

5. Generate and copy the token.

### 2. Save it in the repository

1. Open <https://github.com/marceloduartebr/mailflare/settings/secrets/actions>.
2. **New repository secret** → Name `MAILFLARE_UPDATE_TOKEN`, value: the token → **Add secret**.
3. Optional, under the **Variables** tab: `MAILFLARE_UPDATE_MODE` = `push` to skip the pull request and push straight to `main` (deploys without review). Leave it unset for pull requests.

### 3. Turn on automatic migrations

1. Sign in to <https://mail.mdapps.com.br/admin> as the primary admin and find the **Application update** card.
2. Turn **Auto-update** on and leave **Channel** on **Release**.

With no update token on the Worker, this only applies pending migrations from the 5-minute cron. It never starts a workflow.

### 4. Test it once

1. Open <https://github.com/marceloduartebr/mailflare/actions/workflows/deploy-update.yml> → **Run workflow** → **Run workflow**.
2. When upstream has nothing new, the run ends green with "Already up to date" in its summary. Otherwise a pull request appears under **Pull requests**.

## The "Update available" button in Mailflare

While an update pull request is open, the primary admin sees an **Update available** button in the admin header (with the new version when it can be read). It opens the **Application update** section on `/admin`, which shows the pull request with a link to review and merge it on GitHub.

The Worker finds it through the `MAILFLARE_UPDATE_PR_REPO` variable in `wrangler.jsonc` (`marceloduartebr/mailflare`). It reads GitHub's public API at most every 10 minutes per Worker instance, with no token. If the repository becomes private, or GitHub's shared anonymous limit gets in the way, add a read-only fine-grained token (Pull requests: Read, Contents: Read) as the Worker secret `MAILFLARE_UPDATE_PR_TOKEN`.

## Installing a specific upstream version

Actions → **Mailflare upstream update** → **Run workflow**, and put an upstream commit SHA (or a release tag, once upstream publishes releases) in **target**.

## When a run reports a conflict

The run summary lists the files. Ask Claude in the Mailflare project to "resolve the Mailflare upstream conflict", or by hand:

```bash
git checkout main && git pull
git remote add upstream https://github.com/hieunc229/mailflare.git  # once
git fetch upstream
git checkout -b mailflare-update
.github/mailflare-update/merge.sh upstream/main   # lists the conflicting files and stops
git merge upstream/main                            # redo the merge, fix the files, then:
git add -A && git commit
git push -u origin mailflare-update                # and open a pull request
```

Keep this fork's intent when resolving: its domain, the single `*/5` cron, no `database_id`.

## Rolling back

- Code: Cloudflare dashboard → Workers → `mailflare` → **Deployments** → roll back to the previous version, or revert the merge commit on GitHub.
- Database: migrations are additive and the old code keeps working with a newer schema. If a migration broke data, restore the latest backup in Admin → Database Backups.
