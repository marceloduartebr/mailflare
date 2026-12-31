"use client";

import { useEffect, useState } from "react";
import { removeStaleBootCss } from "@/components/boot-css-utils";

const CACHE_MS = 60_000;
const NONE: ReadonlySet<string> = new Set();
let cached: { at: number; ids: Promise<ReadonlySet<string>> } | null = null;

function loadEnabledPlugins(): Promise<ReadonlySet<string>> {
	if (cached && Date.now() - cached.at < CACHE_MS) return cached.ids;
	const ids = fetch("/api/plugins").then(async (response) => {
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return new Set(((await response.json()) as { enabled: string[] }).enabled);
	});
	const entry = { at: Date.now(), ids };
	cached = entry;
	ids.catch(() => {
		if (cached === entry) cached = null;
	});
	return ids;
}

/** Ids of the plugins that are in the build and switched on. Empty until known; asks nothing when `needed` is false. */
export function useEnabledPlugins(needed: boolean): ReadonlySet<string> {
	const [enabled, setEnabled] = useState<ReadonlySet<string>>(NONE);
	useEffect(() => {
		if (!needed) return;
		let active = true;
		loadEnabledPlugins()
			.then((ids) => {
				if (active) setEnabled(ids);
			})
			.catch(() => undefined);
		return () => {
			active = false;
		};
	}, [needed]);
	return enabled;
}

/** Once the list of switched-on plugins is known, removes what other plugins left to apply at page load. */
export function BootCssCleanup() {
	const enabled = useEnabledPlugins(true);
	useEffect(() => {
		// NONE is "not known yet", which is different from an empty list.
		if (enabled !== NONE) removeStaleBootCss(enabled);
	}, [enabled]);
	return null;
}
