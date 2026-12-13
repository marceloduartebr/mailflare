/**
 * This installation's own update flow (docs/fork-updates.md): a GitHub Action merges upstream Mailflare into a
 * pull request from the `mailflare-update` branch. These helpers describe that pull request for the admin header
 * indicator and the Application update section. Pure, so tests can run them without bindings.
 */

export const PENDING_UPDATE_BRANCH = "mailflare-update";

export interface PendingUpdate {
	number: number;
	title: string;
	url: string;
	createdAt: string;
	/** The `version` in package.json at the pull request's head, when it could be read. */
	version: string | null;
}

/** `owner/name`, or null when the value is not one. */
export function parseRepository(value: string | undefined | null): { owner: string; name: string } | null {
	const match = /^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/.exec(value?.trim() ?? "");
	return match ? { owner: match[1], name: match[2] } : null;
}

interface GitHubPull {
	number?: unknown;
	state?: unknown;
	title?: unknown;
	html_url?: unknown;
	created_at?: unknown;
	head?: { ref?: unknown; sha?: unknown; repo?: { owner?: { login?: unknown } } | null };
}

/** The first open pull request in a GitHub list response that comes from the update branch of this repository. */
export function pickPendingPull(list: unknown, owner: string): { number: number; title: string; url: string; createdAt: string; headSha: string } | null {
	if (!Array.isArray(list)) return null;
	for (const item of list) {
		const pull = item as GitHubPull | null;
		if (pull?.state !== "open" || pull.head?.ref !== PENDING_UPDATE_BRANCH) continue;
		if (String(pull.head?.repo?.owner?.login ?? "").toLowerCase() !== owner.toLowerCase()) continue;
		const url = typeof pull.html_url === "string" && pull.html_url.startsWith("https://github.com/") ? pull.html_url : null;
		const sha = pull.head?.sha;
		if (typeof pull.number !== "number" || !url || typeof sha !== "string") continue;
		return { number: pull.number, title: String(pull.title ?? ""), url, createdAt: String(pull.created_at ?? ""), headSha: sha };
	}
	return null;
}

/** The version string from a package.json body, or null. */
export function readPackageVersion(body: unknown): string | null {
	const version = (body as { version?: unknown } | null)?.version;
	return typeof version === "string" && /^\d+\.\d+\.\d+([-.+][\w.-]+)?$/.test(version) ? version : null;
}
