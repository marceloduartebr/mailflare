#!/usr/bin/env bash
# Runs upstream's tests on the merged tree for .github/workflows/deploy-update.yml.
#
#   .github/mailflare-update/run-tests.sh <upstream commit>
#
# Upstream Mailflare is often pushed with some of its own tests failing. Those
# failures are not ours to fix and must not hold this fork back, so:
#   1. run every test file (minus skip-tests.txt) on the merged tree;
#   2. run the files that failed once more (some upstream tests time CPU and
#      fail on slow runners);
#   3. run the files that still fail on a clean checkout of the upstream commit;
#   4. fail only for tests that fail here but pass on clean upstream, i.e.
#      failures this fork's own changes cause. Names in expected-failures.txt
#      are allowed too (tests of upstream files this fork leaves out).
# Upstream's own failures are listed in $SUMMARY_FILE (the update PR body).
set -euo pipefail

target="${1:?usage: run-tests.sh <upstream commit>}"
here="$(cd "$(dirname "$0")" && pwd)"
summary="${SUMMARY_FILE:-mailflare-update.md}"
work="${RUNNER_TEMP:-$(mktemp -d)}/mailflare-tests"
rm -rf "${work}"; mkdir -p "${work}"

list() { grep -v '^[[:space:]]*\(#\|$\)' "$1" 2>/dev/null || true; }
# Failing test names from a TAP file: file-level crashes and named tests.
failing_names() { sed -nE 's/^[[:space:]]*not ok [0-9]+ - (.*)$/\1/p' "$1" | sed -E 's/[[:space:]]+# (SKIP|TODO).*$//' | sort -u; }
failing_files() {
	{
		grep -oE "location: '[^']*/tests/[^/']+\.test\.mjs" "$1" | sed -E "s#.*/(tests/[^/']+)#\1#"
		sed -nE 's/^not ok [0-9]+ - (tests\/[^ ]+\.test\.mjs)$/\1/p' "$1"
	} | sed '/^$/d' | sort -u
}

skip="$(list "${here}/skip-tests.txt")"
tests=()
for file in tests/*.test.mjs; do
	if printf '%s\n' "${skip}" | grep -qxF "${file}"; then echo "Skipping ${file} (see skip-tests.txt)"; else tests+=("${file}"); fi
done

if node --test --test-reporter=tap "${tests[@]}" > "${work}/merged.tap"; then
	tail -n 12 "${work}/merged.tap"
	exit 0
fi
failed="$(failing_files "${work}/merged.tap")"
if [ -z "${failed}" ]; then cat "${work}/merged.tap"; echo "::error::Tests failed and the failing files could not be read."; exit 1; fi

echo "::group::Retrying once: $(echo ${failed})"
retry_ok=0
node --test --test-reporter=tap ${failed} > "${work}/retry.tap" || retry_ok=$?
cat "${work}/retry.tap"
echo "::endgroup::"
[ "${retry_ok}" -eq 0 ] && { echo "Passed on the retry."; exit 0; }
failed="$(failing_files "${work}/retry.tap")"
[ -n "${failed}" ] || { echo "::error::Tests failed and the failing files could not be read."; exit 1; }

echo "::group::Running $(echo ${failed}) on clean upstream $(git rev-parse --short "${target}")"
base="${work}/upstream"
git worktree add -q --detach "${base}" "${target}"
trap 'git worktree remove --force "${base}" >/dev/null 2>&1 || true' EXIT
ln -s "$(pwd)/node_modules" "${base}/node_modules"
(cd "${base}" && npm run db:bundle > "${work}/upstream-bundle.log" 2>&1) || { cat "${work}/upstream-bundle.log"; echo "::error::Could not prepare clean upstream to compare tests."; exit 1; }
upstream_files=()
for file in ${failed}; do [ -f "${base}/${file}" ] && upstream_files+=("${file}"); done
: > "${work}/upstream.tap"
if [ "${#upstream_files[@]}" -gt 0 ]; then
	(cd "${base}" && node --test --test-reporter=tap "${upstream_files[@]}" > "${work}/upstream.tap") || true
fi
cat "${work}/upstream.tap"
echo "::endgroup::"

failing_names "${work}/retry.tap" > "${work}/ours.txt"
failing_names "${work}/upstream.tap" > "${work}/theirs.txt"
list "${here}/expected-failures.txt" | sort -u > "${work}/expected.txt"
ours_only="$(comm -23 "${work}/ours.txt" "${work}/theirs.txt" | comm -23 - "${work}/expected.txt")"
shared="$(comm -12 "${work}/ours.txt" "${work}/theirs.txt")"

if [ -n "${shared}" ]; then
	{
		printf '\n### Tests upstream itself fails\n\n'
		printf 'These also fail on a clean checkout of upstream `%s`, so they are upstream'"'"'s to fix and do not block this update:\n\n' "$(git rev-parse --short "${target}")"
		printf '%s\n' "${shared}" | sed 's/^/- /'
	} >> "${summary}"
	echo "::warning::$(printf '%s\n' "${shared}" | wc -l) test(s) fail on clean upstream too; not blocking. See the run summary."
fi
if [ -n "${ours_only}" ]; then
	echo "::error::These tests fail only with this fork's changes:"
	printf '%s\n' "${ours_only}" | sed 's/^/  /'
	{
		printf '\n### Tests that fail only with this fork'"'"'s changes\n\n'
		printf '%s\n' "${ours_only}" | sed 's/^/- /'
	} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
	exit 1
fi
echo "Every remaining failure also fails on clean upstream."
