/**
 * Server-side Firebase ID Token verification & Auth Guard.
 *
 * Strictly verifies JWT header (alg=RS256, non-empty kid), expiration,
 * issued-at, subject UID, issuer, audience, and cryptographic RSASSA-PKCS1-v1_5
 * SHA-256 signature against Google's public JWK certs. Fails closed on any error.
 */

export interface AuthenticatedUser {
  uid: string;
  email?: string | undefined;
  name?: string | undefined;
  picture?: string | undefined;
}

export interface AuthVerificationResult {
  authenticated: boolean;
  user: AuthenticatedUser | null;
  error?: string;
}

interface GoogleJwkKey {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

interface CachedJwks {
  keys: GoogleJwkKey[];
  expiresAt: number;
}

let cachedJwks: CachedJwks | null = null;

export const GOOGLE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

/**
 * Fetches and caches Google's public JWKs for Firebase token verification.
 */
async function getGoogleJwks(forceRefresh = false): Promise<GoogleJwkKey[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > now && cachedJwks.keys.length > 0) {
    return cachedJwks.keys;
  }

  try {
    const res = await fetch(GOOGLE_JWKS_URL, {
      headers: { "User-Agent": "MEDGUIDE-AI-AuthVerifier/2.5" },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch Google JWKs (${res.status})`);
    }

    const cacheControl = res.headers.get("cache-control") || "";
    const match = cacheControl.match(/max-age=(\d+)/);
    const maxAgeSeconds = match ? Math.max(60, parseInt(match[1]!, 10)) : 3600;

    const data = (await res.json()) as { keys?: GoogleJwkKey[] };
    const keys = Array.isArray(data.keys) ? data.keys : [];
    if (keys.length === 0) {
      throw new Error("Google JWKS response contained zero signing keys.");
    }

    cachedJwks = {
      keys,
      expiresAt: now + maxAgeSeconds * 1000,
    };
    return cachedJwks.keys;
  } catch (err) {
    if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > now && cachedJwks.keys.length > 0) {
      return cachedJwks.keys;
    }
    throw err;
  }
}

/**
 * Resets the in-memory JWKS cache (for test isolation).
 */
export function clearJwksCacheForTests(): void {
  cachedJwks = null;
}

/**
 * Verifies the incoming Request's Authorization Bearer Firebase ID Token.
 */
export async function verifyAuthToken(
  request: Request,
  options: { requireAuth?: boolean } = { requireAuth: true },
): Promise<AuthVerificationResult> {
  const authHeader = request.headers.get("authorization") || request.headers.get("Authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    if (!options.requireAuth) {
      return { authenticated: false, user: null };
    }
    return {
      authenticated: false,
      user: null,
      error: "Authentication required. Missing or malformed Authorization header.",
    };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return {
      authenticated: false,
      user: null,
      error: "Missing bearer token in Authorization header.",
    };
  }

  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return {
      authenticated: false,
      user: null,
      error: "Malformed JWT token structure.",
    };
  }

  let header: { alg?: unknown; kid?: unknown };
  let payload: {
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    email?: unknown;
    name?: unknown;
    picture?: unknown;
  };

  try {
    const headerJson = Buffer.from(parts[0], "base64url").toString("utf-8");
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf-8");
    header = JSON.parse(headerJson) as typeof header;
    payload = JSON.parse(payloadJson) as typeof payload;
  } catch {
    return {
      authenticated: false,
      user: null,
      error: "Failed to parse JWT header or payload.",
    };
  }

  // 1. Strict header checks (alg must be RS256 and kid must be present)
  if (header.alg !== "RS256") {
    return {
      authenticated: false,
      user: null,
      error: "Unsupported or missing JWT signing algorithm (expected RS256).",
    };
  }

  if (typeof header.kid !== "string" || !header.kid.trim()) {
    return {
      authenticated: false,
      user: null,
      error: "JWT header missing signing key identifier (kid).",
    };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);

  // 2. Expiration check
  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
    return {
      authenticated: false,
      user: null,
      error: "Firebase authentication token has expired. Please refresh your session.",
    };
  }

  // 3. Issued-at check (allow 5-minute clock drift)
  if (typeof payload.iat !== "number" || payload.iat > nowSeconds + 300) {
    return {
      authenticated: false,
      user: null,
      error: "Token issued-at timestamp is invalid or in the future.",
    };
  }

  // 4. Subject (Firebase UID) check
  if (typeof payload.sub !== "string" || !payload.sub.trim() || payload.sub.length > 128) {
    return {
      authenticated: false,
      user: null,
      error: "Token missing valid user subject UID.",
    };
  }

  // 5. Mandatory Project ID, Audience, and Issuer check
  const expectedProjectId =
    process.env["VITE_FIREBASE_PROJECT_ID"] ||
    process.env["FIREBASE_PROJECT_ID"] ||
    (typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_FIREBASE_PROJECT_ID"] as string | undefined)
      : undefined);

  if (!expectedProjectId) {
    return {
      authenticated: false,
      user: null,
      error: "Server Firebase Project ID is not configured.",
    };
  }

  if (payload.aud !== expectedProjectId) {
    return {
      authenticated: false,
      user: null,
      error: `Token audience mismatch (expected ${expectedProjectId}).`,
    };
  }

  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    return {
      authenticated: false,
      user: null,
      error: "Token issuer mismatch.",
    };
  }

  // 6. Mandatory Cryptographic RS256 Signature Verification against Google JWKS (fail-closed)
  if (!globalThis.crypto?.subtle) {
    return {
      authenticated: false,
      user: null,
      error: "WebCrypto subtle verification is unavailable in this runtime.",
    };
  }

  try {
    let jwks = await getGoogleJwks(false);
    let matchingKey = jwks.find((k) => k.kid === header.kid);

    // If key ID wasn't found in cached JWKS, refresh once in case Google rotated certs
    if (!matchingKey) {
      jwks = await getGoogleJwks(true);
      matchingKey = jwks.find((k) => k.kid === header.kid);
    }

    if (!matchingKey) {
      return {
        authenticated: false,
        user: null,
        error: "Firebase token signing key (kid) is not recognized.",
      };
    }

    const cryptoKey = await globalThis.crypto.subtle.importKey(
      "jwk",
      {
        kty: matchingKey.kty,
        n: matchingKey.n,
        e: matchingKey.e,
        alg: "RS256",
        ext: true,
      },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );

    const encoder = new TextEncoder();
    const data = encoder.encode(`${parts[0]}.${parts[1]}`);
    const signature = Buffer.from(parts[2], "base64url");

    const isValid = await globalThis.crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      signature,
      data,
    );

    if (!isValid) {
      return {
        authenticated: false,
        user: null,
        error: "Cryptographic signature verification failed for Firebase token.",
      };
    }
  } catch (cryptoErr) {
    console.warn("[AuthServer] JWK cryptographic verification failed:", cryptoErr);
    return {
      authenticated: false,
      user: null,
      error: "Unable to verify Firebase token signature.",
    };
  }

  return {
    authenticated: true,
    user: {
      uid: payload.sub,
      email: typeof payload.email === "string" ? payload.email : undefined,
      name: typeof payload.name === "string" ? payload.name : undefined,
      picture: typeof payload.picture === "string" ? payload.picture : undefined,
    },
  };
}
