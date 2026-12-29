# Keeping this fork up to date

This repository is Marcelo's install of [hieunc229/mailflare](https://github.com/hieunc229/mailflare). It differs from upstream on purpose:

- `wrangler.jsonc`: no `database_id`, `custom_domain` routes for `mail.duarte.top` and `mail.mdapps.com.br`, `APP_URL` (the main address; passkeys and MCP work only there), `workers_dev` and `preview_urls` off.
- `worker.ts` and `wrangler.jsonc`: one `*/5` cron trigger instead of two (Workers Free allows 5 cron triggers per account).
- `wrangler.jsonc`: `GITHUB_UPDATE_REPO` names this repository, for plugin changes (see below).
- `wrangler.jsonc`: `SYSTEM_EMAIL_FROM` is the sender of password reset mail, on a domain that sends through Resend.
- `.github/`: this fork's own update workflow and this guide. `plugin-update.yml` is upstream's, unchanged.

## Why not the admin "Update Mailflare" button

Mailflare's built-in updater (the **Application update** card on `/admin`) does not fit this install:

- **Release channel**: upstream publishes no GitHub releases, so it never finds an update.
- **Commit channel**: it compares across repositories, which GitHub only allows inside one fork network. This repo was made by the Cloudflare Deploy button, not GitHub's Fork button, so the check fails.
- **Its workflow replaces the whole file tree** with upstream's, which would undo the changes listed above.

The workflow it starts by name, `deploy-update.yml`, is this fork's own in this repository. So with `GITHUB_UPDATE_TOKEN` set on the Worker, that button (or Auto-update) can at most start the merge described below, which opens a pull request. It cannot replace the tree.

## How updates work here

1. Every day at 06:17 (Brasília), `.github/workflows/deploy-update.yml` merges upstream `main` into this repo's `main` with git. Git keeps this fork's changes; if upstream changed the same lines, the run stops, pushes nothing, and lists the files in its summary.
2. It runs the tests and a build, then opens (or refreshes) a pull request **"Update Mailflare from upstream …"** listing the upstream commits and any new database migrations.
   Upstream is sometimes pushed with a few of its own tests failing. The job reruns failing test files once, then runs the ones still failing on a clean copy of upstream: only tests that fail here but pass there (failures this copy's changes cause) stop the update. Upstream's own failures are listed in the pull request. `.github/mailflare-update/skip-tests.txt` and `expected-failures.txt` name tests of upstream files this copy replaces or leaves out on purpose. If the merged code does not build, the job builds clean upstream too: when upstream itself does not build, the run ends without a pull request or a failure and waits for upstream to fix it.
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

1. Sign in to <https://mail.duarte.top/admin> as the primary admin and find the **Application update** card.
2. Turn **Auto-update** on and leave **Channel** on **Release**.

This applies pending migrations from the 5-minute cron. With `GITHUB_UPDATE_TOKEN` on the Worker, it may also start this fork's update workflow when upstream publishes a release, which opens the usual pull request.

### 4. Test it once

1. Open <https://github.com/marceloduartebr/mailflare/actions/workflows/deploy-update.yml> → **Run workflow** → **Run workflow**.
2. When upstream has nothing new, the run ends green with "Already up to date" in its summary. Otherwise a pull request appears under **Pull requests**.

## Installing, updating and removing plugins

Admin → System saves plugin changes by starting `.github/workflows/plugin-update.yml` here. It changes only `mailflare.config.json`, commits that to `main` without a pull request, and Cloudflare deploys it.

It needs, besides the `MAILFLARE_UPDATE_TOKEN` Actions secret above:

| Location | Name | Value |
| --- | --- | --- |
| Worker `mailflare` | `GITHUB_UPDATE_REPO` | Set in `wrangler.jsonc` |
| Worker `mailflare` | `GITHUB_UPDATE_TOKEN` (secret) | Fine-grained token for this repository only: **Actions** and **Contents**, read and write |

Since 0.7.1 upstream no longer ships `mailflare.config.json`: this copy's file is the whole list, and upstream updates leave it alone. New plugin versions are installed from Admin → System. The list keeps `email-spamlite`, the rule-based spam filter Mailflare had before 0.7; upstream's new default is `email-spamml`.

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
