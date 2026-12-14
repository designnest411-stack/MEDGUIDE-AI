import { createFileRoute } from "@tanstack/react-router";
import { checkRateLimit } from "@/lib/rate-limit.server";
import { verifyAuthToken } from "@/lib/auth.server";

export const Route = createFileRoute("/api/models")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await verifyAuthToken(request);
        if (!auth.authenticated || !auth.user) {
          return new Response(
            JSON.stringify({ success: false, error: auth.error ?? "Authentication required." }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }

        try {
          const { getFreeTierPoolMetrics } = await import("@/lib/ai/llm.server");
          const metrics = getFreeTierPoolMetrics();
          return new Response(JSON.stringify({ success: true, metrics }), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            },
          });
        } catch (err) {
          return new Response(JSON.stringify({ success: false, error: (err as Error).message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
      POST: async ({ request }) => {
        const auth = await verifyAuthToken(request);
        if (!auth.authenticated || !auth.user) {
          return new Response(
            JSON.stringify({ success: false, error: auth.error ?? "Authentication required." }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }

        const rateLimit = checkRateLimit(request, `models-probe:${auth.user.uid}`, {
          windowMs: 60_000,
          maxRequests: 10,
        });
        if (!rateLimit.success && rateLimit.response) {
          return rateLimit.response;
        }

        try {
          const body = (await request.json().catch(() => ({}))) as {
            tier?: "workhorse" | "reasoning" | "volume";
            testPrompt?: string;
          };
          const safePrompt =
            typeof body.testPrompt === "string" && body.testPrompt.trim()
              ? body.testPrompt.trim().slice(0, 300)
              : "Confirm AI Engine operational status and response latency.";

          const { callLlm, getFreeTierPoolMetrics } = await import("@/lib/ai/llm.server");
          const t0 = Date.now();
          const res = await callLlm({
            tier: body.tier ?? "workhorse",
            system:
              "You are a clinical decision support verification probe. Answer in under 10 words.",
            messages: [
              {
                role: "user",
                content: safePrompt,
              },
            ],
            maxTokens: 100,
          });
          const elapsed = Date.now() - t0;
          const metrics = getFreeTierPoolMetrics();

          return new Response(
            JSON.stringify({
              success: true,
              model: res.model,
              text: res.text.trim(),
              durationMs: elapsed,
              attemptsCount: res.attemptsCount,
              failoverHistory: res.failoverHistory ?? [],
              totalPoolCapacityRpd: res.totalPoolCapacityRpd,
              searchGroundingUsed: res.searchGroundingUsed ?? false,
              metrics,
            }),
            {
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "no-store",
              },
            },
          );
        } catch (err) {
          return new Response(JSON.stringify({ success: false, error: (err as Error).message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
