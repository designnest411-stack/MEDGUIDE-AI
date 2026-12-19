import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme-provider";
import { cn } from "@/lib/utils";

interface ThemeToggleProps {
  className?: string;
  collapsed?: boolean;
}

export function ThemeToggle({ className, collapsed = false }: ThemeToggleProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
        title={isDark ? "Switch to light theme" : "Switch to dark theme"}
        className={cn(
          "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:border-primary/40 hover:bg-secondary/60 hover:text-primary active:scale-[0.96]",
          className,
        )}
      >
        {isDark ? <Sun className="size-4 text-warning" /> : <Moon className="size-4" />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={cn(
        "group flex w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:border-primary/40 hover:bg-secondary/50 hover:text-primary active:scale-[0.98]",
        className,
      )}
    >
      <span className="flex items-center gap-2.5">
        {isDark ? (
          <Sun className="size-4 text-warning" />
        ) : (
          <Moon className="size-4 text-primary" />
        )}
        <span>{isDark ? "Dark appearance" : "Light appearance"}</span>
      </span>
      <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        {isDark ? "Dark" : "Light"}
      </span>
    </button>
  );
}
