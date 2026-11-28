import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isAllowedRedirectUri, verifyPkce } from "./oauth";
import { buildRedirect } from "./oauth-authorize";
import { safeNextPath } from "./safe-redirect";

describe("verifyPkce", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  it("accepts the matching verifier (RFC 7636 appendix B)", () => {
    expect(challenge).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(verifyPkce(verifier, challenge)).toBe(true);
  });

  it("rejects a different verifier", () => {
    expect(verifyPkce(verifier.replace("d", "e"), challenge)).toBe(false);
  });

  it("rejects malformed verifiers", () => {
    expect(verifyPkce("short", challenge)).toBe(false);
    expect(verifyPkce(`${verifier}!`, challenge)).toBe(false);
  });
});

describe("isAllowedRedirectUri", () => {
  it("allows https and loopback http", () => {
    expect(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:6274/oauth/callback")).toBe(true);
    expect(isAllowedRedirectUri("http://127.0.0.1:33418/callback")).toBe(true);
  });

  it("rejects plain http, other schemes, fragments and garbage", () => {
    expect(isAllowedRedirectUri("http://evil.com/cb")).toBe(false);
    expect(isAllowedRedirectUri("javascript:alert(1)")).toBe(false);
    expect(isAllowedRedirectUri("https://claude.ai/cb#x")).toBe(false);
    expect(isAllowedRedirectUri("not a url")).toBe(false);
  });
});

describe("buildRedirect", () => {
  it("keeps existing query params and skips null values", () => {
    expect(buildRedirect("https://a.com/cb?x=1", { code: "abc", state: null })).toBe(
      "https://a.com/cb?x=1&code=abc"
    );
  });
});

describe("safeNextPath", () => {
  it("allows relative paths", () => {
    expect(safeNextPath("/oauth/authorize?client_id=x")).toBe("/oauth/authorize?client_id=x");
  });

  it("falls back on absolute or protocol-relative URLs", () => {
    expect(safeNextPath("https://evil.com")).toBe("/dashboard");
    expect(safeNextPath("//evil.com")).toBe("/dashboard");
    expect(safeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});
