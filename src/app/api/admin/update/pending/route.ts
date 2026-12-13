import { NextResponse } from "next/server";
import { getPendingUpdate } from "@/lib/update/pending-update";
import { authorizeAdminRequest } from "../utils";

/** The update pull request waiting in this installation's repository, for the primary admin. */
export async function GET(request: Request) {
	const authorization = await authorizeAdminRequest(request);
	if ("error" in authorization) return authorization.error;
	const pending = await getPendingUpdate(authorization.env);
	return NextResponse.json({ pending }, { headers: { "Cache-Control": "no-store" } });
}
