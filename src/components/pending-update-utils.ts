import { authFetch } from "@/lib/auth/client";
import type { PendingUpdate } from "@/lib/update/pending-update-utils";

/** Where the header indicator sends the admin: the Application update section of the admin overview. */
export const UPDATE_SECTION_ID = "application-update";
export const UPDATE_SECTION_HREF = `/admin#${UPDATE_SECTION_ID}`;

const REUSE_MS = 60 * 1000;
let last: { at: number; promise: Promise<PendingUpdate | null> } | null = null;

/** The update pull request waiting to be merged, shared by the header indicator and the update section. */
export function loadPendingUpdate(): Promise<PendingUpdate | null> {
	if (last && Date.now() - last.at < REUSE_MS) return last.promise;
	const promise = (async () => {
		try {
			const response = await authFetch("/api/admin/update/pending", { redirectOnUnauthorized: false });
			if (!response.ok) return null;
			const data = (await response.json()) as { pending?: PendingUpdate | null };
			return data.pending ?? null;
		} catch {
			return null;
		}
	})();
	last = { at: Date.now(), promise };
	return promise;
}

/** Scrolls the update section into view and moves focus there, when the address asks for it. */
export function revealUpdateSection(behavior: ScrollBehavior = "smooth") {
	if (typeof window === "undefined" || window.location.hash !== `#${UPDATE_SECTION_ID}`) return;
	const section = document.getElementById(UPDATE_SECTION_ID);
	if (!section) return;
	const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
	section.scrollIntoView({ behavior: reduce ? "auto" : behavior, block: "start" });
	section.focus({ preventScroll: true });
}
