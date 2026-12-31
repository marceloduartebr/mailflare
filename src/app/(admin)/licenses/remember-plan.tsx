"use client";

import { useEffect } from "react";
import type { ActivatablePlan } from "@/lib/licenses/types";
import { rememberPlan } from "./utils";

/** Notes which checkout page was opened, so activation can try that plan first. */
export function RememberPlan({ plan }: { plan: ActivatablePlan }) {
	useEffect(() => rememberPlan(plan), [plan]);
	return null;
}
