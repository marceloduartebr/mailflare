"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Sparkles } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/design-system";
import { useCurrentUser } from "@/hooks/use-current-user";
import type { PendingUpdate } from "@/lib/update/pending-update-utils";
import { loadPendingUpdate, revealUpdateSection, UPDATE_SECTION_HREF } from "./pending-update-utils";

/** Header pill for the primary admin while an update pull request waits; it opens the Application update section. */
export function PendingUpdateIndicator() {
	const { t } = useLanguage();
	const user = useCurrentUser();
	const pathname = usePathname();
	const [pending, setPending] = useState<PendingUpdate | null>(null);
	const isPrimaryAdmin = !!user?.isPrimaryAdmin;

	useEffect(() => {
		if (!isPrimaryAdmin) return;
		let cancelled = false;
		void loadPendingUpdate().then((next) => {
			if (!cancelled) setPending(next);
		});
		return () => {
			cancelled = true;
		};
	}, [isPrimaryAdmin, pathname]);

	if (!isPrimaryAdmin || !pending) return null;

	const label = pending.version ? t("update.pending.badgeVersion", { version: pending.version }) : t("update.pending.badge");
	return (
		<Button asChild size="sm" className="shrink-0 rounded-full">
			<Link href={UPDATE_SECTION_HREF} title={pending.title} onClick={() => window.setTimeout(() => revealUpdateSection(), 0)}>
				<Sparkles className="h-4 w-4" aria-hidden="true" />
				<span className="max-sm:sr-only">{label}</span>
			</Link>
		</Button>
	);
}
