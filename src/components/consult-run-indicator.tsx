import { useSyncExternalStore } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

import { consultRunStore } from "@/lib/consult-run-store";

/**
 * Floating indicator shown while a consultation is streaming.
 */
export function ConsultRunIndicator() {
  const state = useSyncExternalStore(
    consultRunStore.subscribe,
    consultRunStore.getSnapshot,
    consultRunStore.getServerSnapshot,
  );
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  if (!state.running || pathname === "/consultation") return null;

  const active = Object.entries(state.statuses).find(([, v]) => v.status === "running");

  return (
    <Link
      to="/consultation"
      className="fixed bottom-4 right-4 z-40 flex max-w-[15rem] items-center gap-2.5 rounded-xl border border-primary/35 bg-card px-3.5 py-2.5 shadow-lg transition-[border-color,transform] hover:border-primary active:scale-[0.98] sm:right-6"
    >
      <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-foreground">Consultation running</span>
        <span className="block truncate text-[11px] capitalize text-muted-foreground">
          {active ? active[0].replace(/-/g, " ") : "Streaming agents…"}
        </span>
      </span>
    </Link>
  );
}
