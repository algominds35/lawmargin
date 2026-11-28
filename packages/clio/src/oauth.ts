/** Clio Manage API OAuth (US region). Read-only Authorization Code flow. */

export const CLIO_US_AUTH_BASE = "https://app.clio.com";
export const CLIO_US_API_BASE = "https://app.clio.com/api/v4";

/** Minimum read scopes for Phase 1 vertical slice. Exact names follow Clio developer portal checkboxes. */
export const DEFAULT_READ_SCOPES = [
  "openid",
  "profile",
  "read",
].join(" ");

export interface ClioOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes?: string;
  authBase?: string;
}

export interface ClioTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  /** Space-delimited scopes when returned */
  scope?: string;
}

export function buildAuthorizeUrl(
  config: ClioOAuthConfig,
  state: string,
): string {
  const base = config.authBase ?? CLIO_US_AUTH_BASE;
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    state,
    redirect_on_decline: "true",
  });
  // Clio uses app-configured scopes; some apps also accept `scope`.
  if (config.scopes) {
    params.set("scope", config.scopes);
  }
  return `${base}/oauth/authorize?${params.toString()}`;
}

export async function exchangeAuthorizationCode(
  config: ClioOAuthConfig,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ClioTokenResponse> {
  const base = config.authBase ?? CLIO_US_AUTH_BASE;
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    redirect_uri: config.redirectUri,
  });
  const res = await fetchImpl(`${base}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Clio token exchange failed (${res.status}): ${text}`);
  }
  return (await res.json()) as ClioTokenResponse;
}

export async function refreshAccessToken(
  config: ClioOAuthConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ClioTokenResponse> {
  const base = config.authBase ?? CLIO_US_AUTH_BASE;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
  });
  const res = await fetchImpl(`${base}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Clio token refresh failed (${res.status}): ${text}`);
  }
  return (await res.json()) as ClioTokenResponse;
}

export async function deauthorizeToken(
  config: ClioOAuthConfig,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const base = config.authBase ?? CLIO_US_AUTH_BASE;
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    token,
  });
  const res = await fetchImpl(`${base}/oauth/deauthorize`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok && res.status !== 204) {
    const text = await res.text();
    throw new Error(`Clio deauthorize failed (${res.status}): ${text}`);
  }
}
