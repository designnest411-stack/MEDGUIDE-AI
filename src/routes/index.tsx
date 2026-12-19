import { createFileRoute, Navigate, useRouterState } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Clinical Workspace Login : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Evidence-based clinical decision support platform for clinicians and medical students: case review, literature search and drug safety checks.",
      },
      { property: "og:title", content: "Clinical Workspace Login : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Secure clinical decision support gateway with Google OAuth and multi-tenant patient records.",
      },
    ],
  }),

  component: SignedInHome,
});

// The gateway is rendered by AuthProvider. Only redirect while this route is current.
function SignedInHome() {
  const atHome = useRouterState({ select: (state) => state.location.pathname === "/" });
  return atHome ? <Navigate to="/dashboard" replace /> : null;
}
