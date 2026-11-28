import { NextResponse } from "next/server";
import { deauthorizeToken, decryptTokens } from "@lawmargin/clio";
import { getClioOAuthConfig, getTokenEncryptionKey } from "@/lib/clio-config";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as { connection_id?: string };
  if (!body.connection_id) {
    return NextResponse.json({ error: "connection_id required" }, { status: 400 });
  }

  const service = createServiceClient();
  const { data: conn } = await service
    .from("clio_connections")
    .select("*")
    .eq("id", body.connection_id)
    .maybeSingle();
  if (!conn) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", conn.organization_id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: cred } = await service
    .from("clio_credential_refs")
    .select("secret_ref")
    .eq("clio_connection_id", conn.id)
    .maybeSingle();

  if (cred?.secret_ref) {
    try {
      const tokens = decryptTokens(cred.secret_ref, getTokenEncryptionKey());
      await deauthorizeToken(getClioOAuthConfig(), tokens.accessToken);
    } catch {
      // Best-effort deauthorize
    }
  }

  await service.from("clio_credential_refs").delete().eq("clio_connection_id", conn.id);
  await service
    .from("clio_connections")
    .update({ status: "revoked" })
    .eq("id", conn.id);

  return NextResponse.json({ ok: true });
}
