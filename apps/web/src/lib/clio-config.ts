import {
  DEFAULT_READ_SCOPES,
  type ClioOAuthConfig,
} from "@lawmargin/clio";

export function getClioOAuthConfig(): ClioOAuthConfig {
  const clientId = process.env.CLIO_CLIENT_ID;
  const clientSecret = process.env.CLIO_CLIENT_SECRET;
  const redirectUri =
    process.env.CLIO_REDIRECT_URI ??
    `${process.env.NEXT_PUBLIC_APP_URL}/api/clio/callback`;

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error(
      "Missing CLIO_CLIENT_ID, CLIO_CLIENT_SECRET, or redirect URI",
    );
  }

  return {
    clientId,
    clientSecret,
    redirectUri,
    scopes: process.env.CLIO_SCOPES || DEFAULT_READ_SCOPES,
  };
}

export function getTokenEncryptionKey(): string {
  const key = process.env.CLIO_TOKEN_ENCRYPTION_KEY;
  if (!key || key.length < 32) {
    throw new Error(
      "CLIO_TOKEN_ENCRYPTION_KEY must be set (32+ characters)",
    );
  }
  return key;
}
