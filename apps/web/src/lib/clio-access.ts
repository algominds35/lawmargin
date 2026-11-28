import {
  ClioClient,
  decryptTokens,
  encryptTokens,
  refreshAccessToken,
  type StoredClioTokens,
} from "@lawmargin/clio";
import { getClioOAuthConfig, getTokenEncryptionKey } from "@/lib/clio-config";
import { createServiceClient } from "@/lib/supabase/server";

export async function getClioClientForConnection(connectionId: string) {
  const service = createServiceClient();
  const { data: connection, error } = await service
    .from("clio_connections")
    .select("*")
    .eq("id", connectionId)
    .single();
  if (error || !connection) {
    throw new Error("Clio connection not found");
  }
  if (connection.status !== "connected") {
    throw new Error(`Clio connection status: ${connection.status}`);
  }

  const { data: cred } = await service
    .from("clio_credential_refs")
    .select("*")
    .eq("clio_connection_id", connectionId)
    .single();
  if (!cred?.secret_ref) {
    throw new Error("Missing Clio credentials");
  }

  const key = getTokenEncryptionKey();
  let tokens: StoredClioTokens = decryptTokens(cred.secret_ref, key);
  const expiresSoon =
    new Date(tokens.expiresAt).getTime() < Date.now() + 60_000;

  if (expiresSoon) {
    const refreshed = await refreshAccessToken(
      getClioOAuthConfig(),
      tokens.refreshToken,
    );
    tokens = {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token || tokens.refreshToken,
      expiresAt: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
      scopes: refreshed.scope?.split(/\s+/).filter(Boolean) ?? tokens.scopes,
    };
    await service
      .from("clio_credential_refs")
      .update({
        secret_ref: encryptTokens(tokens, key),
        updated_at: new Date().toISOString(),
      })
      .eq("id", cred.id);
    await service
      .from("clio_connections")
      .update({ token_expires_at: tokens.expiresAt })
      .eq("id", connectionId);
  }

  return {
    client: new ClioClient({ accessToken: tokens.accessToken }),
    connection,
    service,
  };
}
