import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Clio deauthorization webhook/callback.
 * Marks the connection revoked when Clio notifies us.
 */
export async function POST(request: Request) {
  let payload: Record<string, unknown> = {};
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    // form-encoded fallback not required for Phase 1 stub
  }

  const accountId =
    Number(payload.account_id ?? payload.clio_account_id ?? NaN) || null;

  if (accountId) {
    const service = createServiceClient();
    await service
      .from("clio_connections")
      .update({ status: "revoked" })
      .eq("clio_account_id", accountId);
  }

  return NextResponse.json({ ok: true });
}
