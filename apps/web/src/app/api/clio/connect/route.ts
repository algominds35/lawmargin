import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { buildAuthorizeUrl } from "@lawmargin/clio";
import { getClioOAuthConfig } from "@/lib/clio-config";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const { searchParams } = new URL(request.url);
  const organizationId = searchParams.get("organization_id");
  if (!organizationId) {
    return NextResponse.json(
      { error: "organization_id required" },
      { status: 400 },
    );
  }

  const { data: membership } = await supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", organizationId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership || !["owner", "admin", "billing_manager"].includes(membership.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const state = randomBytes(24).toString("hex");
  const service = createServiceClient();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const { error } = await service.from("clio_oauth_states").insert({
    state,
    organization_id: organizationId,
    user_id: user.id,
    expires_at: expiresAt,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const config = getClioOAuthConfig();
  const url = buildAuthorizeUrl(config, state);
  return NextResponse.redirect(url);
}
