import { getRequest, setResponseStatus } from "@tanstack/react-start/server";
import { verifyAuthToken, type AuthenticatedUser } from "@/lib/auth.server";
import { checkRateLimit } from "@/lib/rate-limit.server";

export async function requireServerFnUser(options?: {
  rateLimitPrefix?: string;
  maxRequests?: number;
  windowMs?: number;
}): Promise<AuthenticatedUser> {
  const request = getRequest();
  const auth = await verifyAuthToken(request);
  if (!auth.authenticated || !auth.user) {
    setResponseStatus(401, "Unauthorized");
    throw new Error(auth.error ?? "Authentication required.");
  }

  if (options?.rateLimitPrefix) {
    const rl = checkRateLimit(request, `${options.rateLimitPrefix}:${auth.user.uid}`, {
      maxRequests: options.maxRequests ?? 20,
      windowMs: options.windowMs ?? 60_000,
    });
    if (!rl.success) {
      setResponseStatus(429, "Too Many Requests");
      throw new Error("Rate limit exceeded. Please wait before retrying.");
    }
  }

  return auth.user;
}
