#!/usr/bin/env bash
# Merges an upstream Mailflare commit into the current branch, keeping this
# fork's own changes. Used by .github/workflows/deploy-update.yml; can also be
# run by hand from a clean checkout:
#
#   .github/mailflare-update/merge.sh <upstream commit>
#
# Exit codes: 0 merged (or already up to date), 2 conflicts that need a person.
# Writes a Markdown summary to $SUMMARY_FILE (default: mailflare-update.md).
set -Eeuo pipefail

target="${1:?usage: merge.sh <upstream commit>}"
summary="${SUMMARY_FILE:-mailflare-update.md}"
before="$(git rev-parse HEAD)"

# Any unexpected failure still leaves a summary for the workflow to show.
on_error() {
	[ -s "${summary}" ] || printf 'The merge of upstream `%s` stopped with an unexpected error (line %s). See the job log.\n' "${target}" "$1" > "${summary}"
}
trap 'on_error ${LINENO}' ERR

# Paths whose fork version always wins when upstream changes them too:
# - .github/: this fork keeps its own workflows (upstream's are guarded to run
#   only in hieunc229/mailflare anyway) and its own update workflow.
# - generated migration bundles: rebuilt by every build/deploy script.
# - .env.docker.example: Docker only, not used by this Cloudflare install.
keep_fork() {
	case "$1" in
		.github/*|src/lib/migrations/bundle*.json|.env.docker.example) return 0 ;;
		*) return 1 ;;
	esac
}

# Resolves a conflict in the plugin list. Fails (the file then counts as a
# conflict for a person) when one side has no such file or it is not JSON.
merge_plugin_list() {
	local dir stage
	dir="$(mktemp -d)"
	for stage in 1 2 3; do
		git show ":${stage}:mailflare.config.json" > "${dir}/${stage}.json" 2>/dev/null || return 1
	done
	node "$(dirname "${BASH_SOURCE[0]}")/merge-plugin-list.mjs" "${dir}/1.json" "${dir}/2.json" "${dir}/3.json" > "${dir}/merged.json" || return 1
	cp "${dir}/merged.json" mailflare.config.json
	git add -- mailflare.config.json
}

if git merge-base --is-ancestor "${target}" HEAD; then
	echo "Already up to date with ${target}."
	printf 'Already up to date with upstream `%s`.\n' "$(git rev-parse --short "${target}")" > "${summary}"
	exit 0
fi

short="$(git rev-parse --short "${target}")"
message="Update Mailflare from upstream ${short}"
unresolved=()

if ! git merge --no-ff --no-edit -m "${message}" "${target}"; then
	# Read the list before touching the index: a `git diff` still running in a
	# process substitution holds .git/index.lock against git rm/add/checkout.
	conflicts="$(git diff --name-only --diff-filter=U)"
	while IFS= read -r path; do
		[ -n "${path}" ] || continue
		if [ "${path}" = "pnpm-lock.yaml" ]; then
			if git cat-file -e "${target}:${path}" 2>/dev/null; then
				# Take upstream's; it is checked and regenerated below.
				git checkout --theirs -- "${path}"
				git add -- "${path}"
			else
				# Upstream dropped it (0.6.5 installs with npm only): follow.
				git rm -q -- "${path}"
				echo "Removed ${path}, as upstream did."
			fi
		elif [ "${path}" = "mailflare.config.json" ] && merge_plugin_list; then
			echo "Merged ${path} plugin by plugin."
		elif keep_fork "${path}"; then
			if git cat-file -e "HEAD:${path}" 2>/dev/null; then
				git checkout --ours -- "${path}"
				git add -- "${path}"
			else
				git rm -q --cached -- "${path}" >/dev/null 2>&1 || true
				rm -f -- "${path}"
			fi
			echo "Kept the fork's version of ${path}."
		else
			unresolved+=("${path}")
		fi
	done <<< "${conflicts}"

	if [ "${#unresolved[@]}" -gt 0 ]; then
		{
			printf '## Upstream update needs a hand\n\n'
			printf 'Merging upstream `%s` conflicts with this fork'"'"'s own changes in:\n\n' "${short}"
			for path in "${unresolved[@]}"; do printf -- '- `%s`\n' "${path}"; done
			printf '\nNothing was pushed. Resolve these by hand (see docs/fork-updates.md).\n'
		} > "${summary}"
		git merge --abort
		cat "${summary}"
		exit 2
	fi
	git -c core.editor=true commit --no-edit -m "${message}"
fi

# Upstream workflows that are new since the last update stay out of the fork.
for path in $(git diff --name-only --diff-filter=A "${before}" HEAD -- .github/); do
	git rm -q -- "${path}"
	echo "Left out new upstream file ${path}."
done
if ! git diff --cached --quiet; then
	git commit -q --amend --no-edit
fi

# Cloudflare Workers Builds installs with `pnpm install --frozen-lockfile`
# (pnpm 9.10.0 when the repo names no version), so a pnpm-lock.yaml that no
# longer matches package.json fails the deploy. Upstream has shipped such a
# lock file; regenerate it here (pnpm 9.10 exits without writing on this
# project, so pnpm 10 writes it and 9.10 checks it). Since 0.6.5 upstream
# has no pnpm-lock.yaml and Cloudflare installs with npm from
# package-lock.json, which the workflow's `npm ci` already checks.
lock_note=""
if [ -f pnpm-lock.yaml ] && ! npx -y pnpm@9.10.0 install --frozen-lockfile --lockfile-only --ignore-scripts > /dev/null 2>&1; then
	npx -y pnpm@10.28.0 install --lockfile-only --ignore-scripts --reporter=silent
	if ! npx -y pnpm@9.10.0 install --frozen-lockfile --lockfile-only --ignore-scripts > /dev/null 2>&1; then
		echo "pnpm-lock.yaml is out of date with package.json and could not be regenerated."
		exit 1
	fi
	git add pnpm-lock.yaml
	git commit -q --amend --no-edit
	lock_note="Upstream's pnpm-lock.yaml did not match package.json, so it was regenerated (Cloudflare's build installs with a frozen lock file)."
	echo "${lock_note}"
fi

{
	upstream_count="$(git rev-list --count "${before}..${target}")"
	old_version="$(git show "${before}:package.json" | sed -n 's/^[[:space:]]*"version": "\(.*\)",/\1/p' | head -1)"
	new_version="$(git show HEAD:package.json | sed -n 's/^[[:space:]]*"version": "\(.*\)",/\1/p' | head -1)"
	printf '## Mailflare upstream update\n\n'
	printf 'Merges upstream `%s` (%s new commit(s)). Version: **%s → %s**.\n\n' "${short}" "${upstream_count}" "${old_version:-?}" "${new_version:-?}"
	migrations="$(git diff --name-only --diff-filter=A "${before}" HEAD -- drizzle/migrations/ | grep '\.sql$' || true)"
	if [ -n "${migrations}" ]; then
		printf '### Database migrations in this update\n\n'
		printf '%s\n' "${migrations}" | sed 's/^/- `/; s/$/`/'
		printf '\nAfter Cloudflare deploys, they are applied by Auto-update within 5 minutes, or by **/admin → Update database**.\n\n'
	else
		printf 'No new database migrations.\n\n'
	fi
	if [ -n "${lock_note}" ]; then printf '%s\n\n' "${lock_note}"; fi
	printf '### Upstream commits\n\n'
	git log --no-merges --format='- %h %s' "${before}..${target}" | head -60
	if [ "$(git rev-list --no-merges --count "${before}..${target}")" -gt 60 ]; then
		printf -- '- …and more\n'
	fi
} > "${summary}"
cat "${summary}"
