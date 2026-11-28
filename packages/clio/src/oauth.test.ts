import { describe, expect, it } from "vitest";
import { buildAuthorizeUrl, encryptTokens, decryptTokens } from "./index";

describe("Clio OAuth helpers", () => {
  it("builds authorize URL with state", () => {
    const url = buildAuthorizeUrl(
      {
        clientId: "cid",
        clientSecret: "sec",
        redirectUri: "http://localhost:3000/api/clio/callback",
      },
      "abc123",
    );
    expect(url).toContain("https://app.clio.com/oauth/authorize?");
    expect(url).toContain("client_id=cid");
    expect(url).toContain("state=abc123");
    expect(url).toContain("response_type=code");
  });

  it("round-trips encrypted tokens", () => {
    const key = "test-encryption-key-at-least-32-chars!!";
    const payload = {
      accessToken: "access",
      refreshToken: "refresh",
      expiresAt: "2030-01-01T00:00:00.000Z",
      scopes: ["read"],
    };
    const blob = encryptTokens(payload, key);
    expect(decryptTokens(blob, key)).toEqual(payload);
  });
});
