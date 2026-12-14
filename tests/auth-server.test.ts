import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import crypto from "node:crypto";
import { clearJwksCacheForTests, GOOGLE_JWKS_URL, verifyAuthToken } from "@/lib/auth.server";

describe("Server-Side Firebase Auth Verifier (RS256 Fail-Closed)", () => {
  const TEST_PROJECT_ID = "clinical-insight-engine";
  const TEST_KID = "test-firebase-kid-001";
  let privateKey: crypto.KeyObject;
  let publicJwk: JsonWebKey & { kid: string; alg: string; use: string };
  let originalFetch: typeof globalThis.fetch;
  let originalProjectId: string | undefined;

  function signTestJwt(
    headerObj: Record<string, unknown>,
    payloadObj: Record<string, unknown>,
    overrideSig?: string,
  ): string {
    const h = Buffer.from(JSON.stringify(headerObj)).toString("base64url");
    const p = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
    if (overrideSig !== undefined) {
      return `${h}.${p}.${overrideSig}`;
    }
    const signer = crypto.createSign("RSA-SHA256");
    signer.update(`${h}.${p}`);
    signer.end();
    const sig = signer.sign(privateKey).toString("base64url");
    return `${h}.${p}.${sig}`;
  }

  beforeAll(() => {
    const pair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    privateKey = pair.privateKey;
    const exported = pair.publicKey.export({ format: "jwk" }) as JsonWebKey;
    publicJwk = {
      ...exported,
      kid: TEST_KID,
      alg: "RS256",
      use: "sig",
    };

    originalProjectId = process.env["VITE_FIREBASE_PROJECT_ID"];
    process.env["VITE_FIREBASE_PROJECT_ID"] = TEST_PROJECT_ID;

    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === GOOGLE_JWKS_URL) {
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: {
            "content-type": "application/json",
            "cache-control": "public, max-age=3600",
          },
        });
      }
      throw new Error(`Unexpected fetch in auth test: ${url}`);
    }) as typeof globalThis.fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
    if (originalProjectId === undefined) {
      delete process.env["VITE_FIREBASE_PROJECT_ID"];
    } else {
      process.env["VITE_FIREBASE_PROJECT_ID"] = originalProjectId;
    }
  });

  beforeEach(() => {
    clearJwksCacheForTests();
  });

  it("should reject requests without Authorization header", async () => {
    const req = new Request("https://example.com/api/consult", { method: "POST" });
    const res = await verifyAuthToken(req);
    expect(res.authenticated).toBe(false);
    expect(res.user).toBeNull();
    expect(res.error).toContain("Missing or malformed Authorization header");
  });

  it("should reject malformed Authorization headers", async () => {
    const req = new Request("https://example.com/api/consult", {
      method: "POST",
      headers: { Authorization: "Basic dXNlcjpwYXNz" },
    });
    const res = await verifyAuthToken(req);
    expect(res.authenticated).toBe(false);
    expect(res.user).toBeNull();
  });

  it("should reject non-JWT token strings", async () => {
    const req = new Request("https://example.com/api/consult", {
      method: "POST",
      headers: { Authorization: "Bearer not-a-valid-jwt" },
    });
    const res = await verifyAuthToken(req);
    expect(res.authenticated).toBe(false);
    expect(res.error).toContain("Malformed JWT");
  });

  it("should reject expired Firebase tokens", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signTestJwt(
      { alg: "RS256", kid: TEST_KID },
      {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: "user-12345",
        exp: now - 3600,
        iat: now - 7200,
      },
    );
    const req = new Request("https://example.com/api/consult", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const res = await verifyAuthToken(req);
    expect(res.authenticated).toBe(false);
    expect(res.error).toContain("expired");
  });

  it("should reject tokens with missing subject UID", async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signTestJwt(
      { alg: "RS256", kid: TEST_KID },
      {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        exp: now + 3600,
        iat: now - 60,
      },
    );
    const req = new Request("https://example.com/api/consult", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const res = await verifyAuthToken(req);
    expect(res.authenticated).toBe(false);
    expect(res.error).toContain("missing valid user subject UID");
  });

  it("should reject forged tokens missing kid or using alg=none", async () => {
    const now = Math.floor(Date.now() / 1000);
    const noKidToken = signTestJwt(
      { alg: "RS256" },
      {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: "victim-uid",
        exp: now + 3600,
        iat: now - 60,
      },
      "fake-sig",
    );
    const res1 = await verifyAuthToken(
      new Request("https://example.com/api/consult", {
        method: "POST",
        headers: { Authorization: `Bearer ${noKidToken}` },
      }),
    );
    expect(res1.authenticated).toBe(false);
    expect(res1.error).toContain("kid");

    const algNoneToken = signTestJwt(
      { alg: "none", kid: TEST_KID },
      {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: "victim-uid",
        exp: now + 3600,
        iat: now - 60,
      },
      "fake-sig",
    );
    const res2 = await verifyAuthToken(
      new Request("https://example.com/api/consult", {
        method: "POST",
        headers: { Authorization: `Bearer ${algNoneToken}` },
      }),
    );
    expect(res2.authenticated).toBe(false);
    expect(res2.error).toContain("RS256");
  });

  it("should reject tokens with unknown kid or invalid cryptographic signature", async () => {
    const now = Math.floor(Date.now() / 1000);
    const unknownKid = signTestJwt(
      { alg: "RS256", kid: "attacker-unrecognized-kid" },
      {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: "victim-uid",
        exp: now + 3600,
        iat: now - 60,
      },
      "fake-sig",
    );
    const res1 = await verifyAuthToken(
      new Request("https://example.com/api/consult", {
        method: "POST",
        headers: { Authorization: `Bearer ${unknownKid}` },
      }),
    );
    expect(res1.authenticated).toBe(false);
    expect(res1.error).toContain("not recognized");

    const badSig = signTestJwt(
      { alg: "RS256", kid: TEST_KID },
      {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: "victim-uid",
        exp: now + 3600,
        iat: now - 60,
      },
      Buffer.from("tampered-signature").toString("base64url"),
    );
    const res2 = await verifyAuthToken(
      new Request("https://example.com/api/consult", {
        method: "POST",
        headers: { Authorization: `Bearer ${badSig}` },
      }),
    );
    expect(res2.authenticated).toBe(false);
    expect(res2.error).toContain("Cryptographic signature verification failed");
  });

  it("should accept a valid RS256-signed Firebase token matching JWKS and extract claims", async () => {
    const now = Math.floor(Date.now() / 1000);
    const validToken = signTestJwt(
      { alg: "RS256", kid: TEST_KID },
      {
        aud: TEST_PROJECT_ID,
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        sub: "clinician_dr_sharma_981",
        email: "sharma.clinician@aiims.edu",
        name: "Dr. R. Sharma",
        exp: now + 3600,
        iat: now - 60,
      },
    );

    const req = new Request("https://example.com/api/consult", {
      method: "POST",
      headers: { Authorization: `Bearer ${validToken}` },
    });
    const res = await verifyAuthToken(req);
    expect(res.authenticated).toBe(true);
    expect(res.user?.uid).toBe("clinician_dr_sharma_981");
    expect(res.user?.email).toBe("sharma.clinician@aiims.edu");
    expect(res.user?.name).toBe("Dr. R. Sharma");
  });
});
