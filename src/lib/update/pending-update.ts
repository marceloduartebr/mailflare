import { PENDING_UPDATE_BRANCH, parseRepository, pickPendingPull, readPackageVersion, type PendingUpdate } from "./pending-update-utils";

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
const TIMEOUT_MS = 8000;
/** GitHub allows 60 unauthenticated requests an hour per address, shared with everyone on it, so ask rarely. */
const CACHE_MS = 10 * 60 * 1000;

let cached: { key: string; at: number; value: PendingUpdate | null } | null = null;

async function readJson(url: string, token: string | undefined, fetcher: typeof fetch): Promise<unknown> {
	const response = await fetcher(url, {
		signal: AbortSignal.timeout(TIMEOUT_MS),
		headers: {
			Accept: "application/vnd.github+json, application/json",
			"User-Agent": "mailflare",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		},
	});
	if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
	return response.json();
}

/**
 * The update pull request waiting in this installation's repository (`MAILFLARE_UPDATE_PR_REPO`), or null when there
 * is none, the variable is unset or GitHub cannot be read. Reads only public data; `MAILFLARE_UPDATE_PR_TOKEN`
 * (read-only) is used when set, for a private repository or to avoid the shared anonymous rate limit.
 */
export async function getPendingUpdate(env: CloudflareEnv, { fresh = false, fetcher = fetch }: { fresh?: boolean; fetcher?: typeof fetch } = {}): Promise<PendingUpdate | null> {
	const values = env as unknown as Record<string, string | undefined>;
	const repository = parseRepository(values.MAILFLARE_UPDATE_PR_REPO);
	if (!repository) return null;
	const token = values.MAILFLARE_UPDATE_PR_TOKEN?.trim() || undefined;
	const key = `${repository.owner}/${repository.name}`;
	if (!fresh && cached?.key === key && Date.now() - cached.at < CACHE_MS) return cached.value;

	let value: PendingUpdate | null = null;
	try {
		const list = await readJson(`${API}/repos/${key}/pulls?state=open&head=${repository.owner}:${PENDING_UPDATE_BRANCH}&per_page=5`, token, fetcher);
		const pull = pickPendingPull(list, repository.owner);
		if (pull) {
			let version: string | null = null;
			try {
				version = readPackageVersion(await readJson(`${RAW}/${key}/${pull.headSha}/package.json`, token, fetcher));
			} catch {
				// The version is a nicety; the pull request alone is enough to show.
			}
			value = { number: pull.number, title: pull.title, url: pull.url, createdAt: pull.createdAt, version };
		}
	} catch (error) {
		console.warn("Could not read the pending Mailflare update", error);
		// Keep showing what was last seen rather than hiding a waiting update on a passing GitHub error.
		if (cached?.key === key) return cached.value;
		return null;
	}
	cached = { key, at: Date.now(), value };
	return value;
}
