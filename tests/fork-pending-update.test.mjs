import assert from "node:assert/strict";
import test, { after } from "node:test";
import { loadFixture } from "./helpers/fixtures.mjs";

// This installation's update indicator (docs/fork-updates.md): finds the open pull request from the update branch.
const fixture = await loadFixture({ name: "fork-pending-update", entryPoint: "src/lib/update/pending-update.ts", mocks: {} });
const { getPendingUpdate } = await fixture.import();
after(() => fixture.dispose());

const pull = (overrides = {}) => ({
	number: 7,
	state: "open",
	title: "Update Mailflare from upstream abc1234",
	html_url: "https://github.com/owner/repo/pull/7",
	created_at: "2026-12-13T09:00:00Z",
	head: { ref: "mailflare-update", sha: "f".repeat(40), repo: { owner: { login: "owner" } } },
	...overrides,
});

function fakeFetch(routes) {
	const calls = [];
	const fetcher = async (url, init) => {
		calls.push({ url: String(url), auth: init?.headers?.Authorization });
		for (const [prefix, answer] of routes) {
			if (String(url).startsWith(prefix)) return typeof answer === "function" ? answer() : new Response(JSON.stringify(answer), { status: 200 });
		}
		return new Response("not found", { status: 404 });
	};
	return { fetcher, calls };
}

test("no repository variable means no request and no update", async () => {
	const { fetcher, calls } = fakeFetch([]);
	assert.equal(await getPendingUpdate({}, { fresh: true, fetcher }), null);
	assert.equal(await getPendingUpdate({ MAILFLARE_UPDATE_PR_REPO: "not a repo" }, { fresh: true, fetcher }), null);
	assert.equal(calls.length, 0);
});

test("an open update pull request is returned with the version at its head", async () => {
	const { fetcher, calls } = fakeFetch([
		["https://api.github.com/repos/owner/repo/pulls?state=open&head=owner:mailflare-update", [pull()]],
		[`https://raw.githubusercontent.com/owner/repo/${"f".repeat(40)}/package.json`, { version: "0.6.1" }],
	]);
	const pending = await getPendingUpdate({ MAILFLARE_UPDATE_PR_REPO: "owner/repo" }, { fresh: true, fetcher });
	assert.deepEqual(pending, { number: 7, title: "Update Mailflare from upstream abc1234", url: "https://github.com/owner/repo/pull/7", createdAt: "2026-12-13T09:00:00Z", version: "0.6.1" });
	assert.equal(calls[0].auth, undefined);
});

test("pull requests from other branches, owners or with odd links are ignored", async () => {
	const { fetcher } = fakeFetch([
		["https://api.github.com/", [pull({ head: { ref: "other", sha: "a".repeat(40), repo: { owner: { login: "owner" } } } }), pull({ head: { ref: "mailflare-update", sha: "b".repeat(40), repo: { owner: { login: "someone" } } } }), pull({ html_url: "javascript:alert(1)" })]],
	]);
	assert.equal(await getPendingUpdate({ MAILFLARE_UPDATE_PR_REPO: "owner/repo" }, { fresh: true, fetcher }), null);
});

test("an unreadable version still shows the update, and the token is sent when set", async () => {
	const { fetcher, calls } = fakeFetch([["https://api.github.com/", [pull()]]]);
	const pending = await getPendingUpdate({ MAILFLARE_UPDATE_PR_REPO: "owner/repo", MAILFLARE_UPDATE_PR_TOKEN: "tok" }, { fresh: true, fetcher });
	assert.equal(pending?.number, 7);
	assert.equal(pending?.version, null);
	assert.equal(calls[0].auth, "Bearer tok");
});

test("a GitHub error keeps the last answer and the cache avoids a second request", async () => {
	const ok = fakeFetch([["https://api.github.com/", [pull()]]]);
	await getPendingUpdate({ MAILFLARE_UPDATE_PR_REPO: "owner/repo" }, { fresh: true, fetcher: ok.fetcher });
	const down = fakeFetch([["https://api.github.com/", () => new Response("rate limited", { status: 403 })]]);
	assert.equal((await getPendingUpdate({ MAILFLARE_UPDATE_PR_REPO: "owner/repo" }, { fresh: true, fetcher: down.fetcher }))?.number, 7);
	const cachedCall = fakeFetch([]);
	assert.equal((await getPendingUpdate({ MAILFLARE_UPDATE_PR_REPO: "owner/repo" }, { fetcher: cachedCall.fetcher }))?.number, 7);
	assert.equal(cachedCall.calls.length, 0);
});
