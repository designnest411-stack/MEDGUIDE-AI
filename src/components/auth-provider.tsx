import React from "react";
import type { User } from "firebase/auth";
import { onAuthStateChanged } from "firebase/auth";
import { Loader2 } from "lucide-react";
import { Gateway } from "./gateway";

import { auth, loginWithGoogle, getRedirectResult } from "@/lib/firebase";
import { useNavigate, useRouterState } from "@tanstack/react-router";

const PUBLIC_ROUTES = new Set(["/privacy", "/terms"]);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [mounted, setMounted] = React.useState(false);
  const [isLoggingIn, setIsLoggingIn] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);

  const navigate = useNavigate();
  const location = useRouterState({ select: (s) => s.location });
  const isPublicRoute = PUBLIC_ROUTES.has(location.pathname);

  React.useEffect(() => {
    setMounted(true);

    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        setLoading(false);
        if (currentUser) {
          setIsLoggingIn(false);
          setAuthError(null);
        }
      },
      (err) => {
        setAuthError(err.message);
        setLoading(false);
        setIsLoggingIn(false);
      },
    );

    getRedirectResult(auth)
      .then((cred) => {
        if (cred?.user) {
          setUser(cred.user);
          setIsLoggingIn(false);
          setAuthError(null);
          if (location.pathname === "/") {
            void navigate({ to: "/dashboard" });
          }
        }
      })
      .catch((err: unknown) => {
        const e = err as { code?: string; message?: string };
        if (e?.code === "auth/unauthorized-domain") {
          setAuthError(
            `Domain "${window.location.hostname}" is not authorized in Firebase Console. Please add "${window.location.hostname}" under Firebase Auth > Settings > Authorized domains.`,
          );
        } else if (e?.code && e.code !== "auth/popup-closed-by-user") {
          setAuthError(e.message ?? "Authentication failed.");
        }
      })
      .finally(() => {
        setLoading(false);
      });

    return () => unsubscribe();
  }, [location.pathname, navigate]);

  const handleLogin = () => {
    setIsLoggingIn(true);
    setAuthError(null);

    loginWithGoogle()
      .then((res) => {
        if (res?.user) {
          setUser(res.user);
          if (location.pathname === "/") {
            void navigate({ to: "/dashboard" });
          }
        }
        setIsLoggingIn(false);
      })

      .catch((err: unknown) => {
        const e = err as { code?: string; message?: string };
        if (e?.code === "auth/popup-blocked") {
          setAuthError(
            "Your browser or ad-blocker blocked the popup window. Please allow popups or disable ad-blockers for this site.",
          );
        } else if (e?.code === "auth/unauthorized-domain") {
          setAuthError(
            `Domain "${window.location.hostname}" is not authorized in Firebase Console. Please add "${window.location.hostname}" under Firebase Auth > Settings > Authorized domains.`,
          );
        } else if (e?.code === "auth/popup-closed-by-user") {
          // Closed by user
        } else if (e?.message) {
          setAuthError(e.message);
        }
        setIsLoggingIn(false);
      });
  };

  if (isPublicRoute) {
    return <>{children}</>;
  }

  if (location.pathname === "/" && !user) {
    return <Gateway pending={isLoggingIn} error={authError} onLogin={handleLogin} />;
  }

  if (!mounted || loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return <Gateway pending={isLoggingIn} error={authError} onLogin={handleLogin} />;
  return <>{children}</>;
}
