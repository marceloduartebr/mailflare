#!/usr/bin/env bash
# Builds the merged tree for .github/workflows/deploy-update.yml.
#
#   .github/mailflare-update/build.sh <upstream commit>
#
# Exit codes: 0 built; 1 the build fails only with this fork's changes;
# 3 clean upstream does not build either, so the update waits for upstream
# (nothing is pushed, and the run is not marked failed).
set -euo pipefail

target="${1:?usage: build.sh <upstream commit>}"
work="${RUNNER_TEMP:-$(mktemp -d)}/mailflare-build"
rm -rf "${work}"; mkdir -p "${work}"
short="$(git rev-parse --short "${target}")"

if npm run build > "${work}/merged.log" 2>&1; then
	tail -n 5 "${work}/merged.log"
	exit 0
fi
cat "${work}/merged.log"
echo "::group::The merged build failed; building clean upstream ${short} to compare"
base="${work}/upstream"
git worktree add -q --detach "${base}" "${target}"
cleanup() {
	git worktree remove --force "${base}" > /dev/null 2>&1 || true
	# Point the plugin links in node_modules back at this tree.
	npm run db:bundle > /dev/null 2>&1 || true
}
trap cleanup EXIT
ln -s "$(pwd)/node_modules" "${base}/node_modules"
upstream_ok=0
(cd "${base}" && npm run build > "${work}/upstream.log" 2>&1) || upstream_ok=$?
tail -n 40 "${work}/upstream.log"
echo "::endgroup::"

error="$(grep -m1 -E 'MISSING_EXPORT|ERROR|Error:' "${work}/merged.log" | sed -E 's/\x1b\[[0-9;]*m//g' | cut -c1-300 || true)"
if [ "${upstream_ok}" -ne 0 ]; then
	{
		printf '## Waiting for upstream\n\n'
		printf 'Upstream `%s` does not build on its own (a clean checkout fails the same way), so nothing was pushed. The next run picks it up once upstream fixes it.\n\n' "${short}"
		[ -n "${error}" ] && printf '```\n%s\n```\n' "${error}"
	} > "${work}/waiting.md"
	cat "${work}/waiting.md" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
	echo "::warning::Upstream ${short} does not build on a clean checkout either; waiting for upstream. ${error}"
	exit 3
fi
echo "::error::The build fails only with this fork's changes (clean upstream ${short} builds). ${error}"
exit 1
