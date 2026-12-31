import type { LicensePlan, LicenseState, PaymugLicenseResponse } from "./types";
import { LICENSE_PRODUCT_IDS } from "./constants";

export async function hashLicenseKey(licenseKey: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(licenseKey));
	return Array.from(new Uint8Array(digest))
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

export function parseFeatures(value: string): string[] {
	try {
		const parsed = JSON.parse(value);
		return Array.isArray(parsed) ? parsed.filter((feature): feature is string => typeof feature === "string") : [];
	} catch {
		return [];
	}
}

export function parsePaymugLicenseResponse(value: unknown): PaymugLicenseResponse {
	if (!value || typeof value !== "object") throw new Error("Paymug returned an invalid license response");
	const response = value as Record<string, unknown>;
	const states: LicenseState[] = ["active", "invalid", "expired", "deactivated"];

	if (typeof response.valid !== "boolean" || !states.includes(response.state as LicenseState)) {
		throw new Error("Paymug returned an invalid license response");
	}

	return {
		valid: response.valid,
		state: response.state as PaymugLicenseResponse["state"],
		instanceId: typeof response.instanceId === "string" ? response.instanceId : undefined,
		productId: typeof response.productId === "string" ? response.productId : undefined,
		plan: typeof response.plan === "string" ? response.plan : undefined,
		features: Array.isArray(response.features)
			? response.features.filter((feature): feature is string => typeof feature === "string")
			: undefined,
		seatLimit: response.seatLimit === null ? null : typeof response.seatLimit === "number" && Number.isInteger(response.seatLimit) && response.seatLimit >= 0 ? response.seatLimit : undefined,
	};
}

export function normalizeLicensePlan(productId: string | undefined, plan: string | undefined): LicensePlan | null {
	if (productId) {
		if (productId === LICENSE_PRODUCT_IDS.pro) return "pro";
		if (productId === LICENSE_PRODUCT_IDS.team) return "team";
		if (productId === LICENSE_PRODUCT_IDS.business) return "business";
		return null;
	}

	const normalized = plan?.trim().toLowerCase();
	return normalized === "pro" || normalized === "team" || normalized === "business" ? normalized : null;
}

export const LICENSE_WRONG_PLAN_MESSAGE = "This key is not a Mailflare license.";

/** The reason Paymug gave for refusing a key, in words the admin can act on. */
export function getLicenseRejectionMessage(body: unknown): string {
	const reason = (body as { error?: unknown } | null)?.error;
	if (typeof reason !== "string" || !reason.trim()) return "Paymug rejected this license key.";
	if (reason === "This license is not for this application") return LICENSE_WRONG_PLAN_MESSAGE;
	if (reason === "License is already activated on another device" || reason.startsWith("License seat limit reached")) {
		return `${reason}. Deactivate it on another installation before retrying.`;
	}
	return reason.slice(0, 200);
}
