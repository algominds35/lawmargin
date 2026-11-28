import { NextResponse } from "next/server";
import {
  ClioClient,
  encryptTokens,
  exchangeAuthorizationCode,
} from "@lawmargin/clio";
import { getClioOAuthConfig, getTokenEncryptionKey } from "@/lib/clio-config";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const errorParam = searchParams.get("error");

  if (errorParam) {
    return NextResponse.redirect(
      `${appUrl}/app/settings/clio?error=${encodeURIComponent(errorParam)}`,
    );
  }
  if (!code || !state) {
    return NextResponse.redirect(
      `${appUrl}/app/settings/clio?error=missing_code`,
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(`${appUrl}/login`);
  }

  const service = createServiceClient();
  const { data: oauthState } = await service
    .from("clio_oauth_states")
    .select("*")
    .eq("state", state)
    .maybeSingle();

  if (!oauthState || oauthState.user_id !== user.id) {
    return NextResponse.redirect(
      `${appUrl}/app/settings/clio?error=invalid_state`,
    );
  }
  if (new Date(oauthState.expires_at).getTime() < Date.now()) {
    return NextResponse.redirect(
      `${appUrl}/app/settings/clio?error=state_expired`,
    );
  }

  await service.from("clio_oauth_states").delete().eq("state", state);

  try {
    const config = getClioOAuthConfig();
    const tokens = await exchangeAuthorizationCode(config, code);
    const client = new ClioClient({ accessToken: tokens.access_token });
    const who = await client.whoAmI();
    const account = who.data.account;
    const expiresAt = new Date(
      Date.now() + tokens.expires_in * 1000,
    ).toISOString();
    const scopes = tokens.scope?.split(/\s+/).filter(Boolean) ?? [];

    const { data: existing } = await service
      .from("clio_connections")
      .select("id")
      .eq("organization_id", oauthState.organization_id)
      .eq("region", "us")
      .maybeSingle();

    let connectionId = existing?.id as string | undefined;
    if (connectionId) {
      await service
        .from("clio_connections")
        .update({
          clio_account_id: account?.id ?? null,
          clio_account_name: account?.name ?? null,
          status: "connected",
          scopes_granted: scopes,
          connected_by_user_id: user.id,
          token_expires_at: expiresAt,
        })
        .eq("id", connectionId);
    } else {
      const { data: created, error } = await service
        .from("clio_connections")
        .insert({
          organization_id: oauthState.organization_id,
          clio_account_id: account?.id ?? null,
          clio_account_name: account?.name ?? null,
          region: "us",
          status: "connected",
          scopes_granted: scopes,
          connected_by_user_id: user.id,
          token_expires_at: expiresAt,
        })
        .select("id")
        .single();
      if (error) throw error;
      connectionId = created.id;
    }

    const blob = encryptTokens(
      {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt,
        scopes,
      },
      getTokenEncryptionKey(),
    );

    await service.from("clio_credential_refs").upsert(
      {
        organization_id: oauthState.organization_id,
        clio_connection_id: connectionId,
        provider: "app_encrypted",
        secret_ref: blob,
        key_version: 1,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "clio_connection_id" },
    );

    return NextResponse.redirect(`${appUrl}/app/settings/clio?connected=1`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "oauth_failed";
    return NextResponse.redirect(
      `${appUrl}/app/settings/clio?error=${encodeURIComponent(message)}`,
    );
  }
}
