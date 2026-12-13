"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Sparkles } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button, InfoRow } from "@/design-system";
import type { PendingUpdate } from "@/lib/update/pending-update-utils";
import { loadPendingUpdate, revealUpdateSection, UPDATE_SECTION_ID } from "./pending-update-utils";

/**
 * The update pull request waiting in this installation's repository, shown at the top of the Application update
 * section. Merging it on GitHub deploys the update; the auto-update switch below then applies its migrations.
 */
export function PendingUpdateNotice() {
	const { t } = useLanguage();
	const [pending, setPending] = useState<PendingUpdate | null>(null);

	useEffect(() => {
		let cancelled = false;
		void loadPendingUpdate().then((next) => {
			if (!cancelled) setPending(next);
		});
		const onHash = () => revealUpdateSection();
		window.addEventListener("hashchange", onHash);
		return () => {
			cancelled = true;
			window.removeEventListener("hashchange", onHash);
		};
	}, []);

	// Arriving from the header indicator: the section exists only once this component has mounted.
	useEffect(() => {
		revealUpdateSection("auto");
	}, [pending]);

	if (!pending) return null;

	const opened = pending.createdAt ? new Date(pending.createdAt) : null;
	return (
		<InfoRow className="mb-4" role="status">
			<Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-accent-strong" aria-hidden="true" />
			<div className="min-w-0 flex-1">
				<p className="font-medium text-fg">
					{pending.version ? t("update.pending.titleVersion", { version: pending.version }) : t("update.pending.title")}
				</p>
				<p className="mt-1 text-sm text-fg-muted">
					#{pending.number} {pending.title}
					{opened && !Number.isNaN(opened.getTime()) ? ` · ${opened.toLocaleString()}` : ""}
				</p>
				<p className="mt-1 text-sm text-fg-muted">{t("update.pending.hint")}</p>
				<Button asChild size="sm" variant="outline" className="mt-3">
					<a href={pending.url} target="_blank" rel="noopener noreferrer">
						{t("update.pending.review")}
						<ExternalLink className="h-4 w-4" aria-hidden="true" />
					</a>
				</Button>
			</div>
		</InfoRow>
	);
}

export { UPDATE_SECTION_ID };
