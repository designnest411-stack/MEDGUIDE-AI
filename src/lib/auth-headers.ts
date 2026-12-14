import { auth } from "@/lib/firebase";

/**
 * Retrieves the current Firebase user's ID token as an Authorization header
 * for authenticated API routes and TanStack Start server functions.
 */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const token = await auth.currentUser?.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}
