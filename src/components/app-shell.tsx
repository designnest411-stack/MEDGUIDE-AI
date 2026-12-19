import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { SidebarProvider, SidebarTrigger } from "./ui/sidebar";
import { AppSidebar } from "./app-sidebar";
import { AssistantWidget } from "./assistant-widget";
import { CommandPalette } from "./command-palette";
import { ThemeToggle } from "./theme-toggle";
import { DISCLAIMER } from "@/lib/agents/types";
import { cn } from "@/lib/utils";

interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}

export function AppShell({ title, subtitle, actions, children, wide }: AppShellProps) {
  return (
    <SidebarProvider className="workspace">
      <a
        className="sr-only z-50 rounded-md bg-card px-3 py-2 text-sm font-medium text-foreground shadow-md focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        href="#workspace"
      >
        Skip to content
      </a>
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col bg-background">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border/80 bg-background/85 px-4 backdrop-blur-md sm:px-6">
          <SidebarTrigger className="size-8 shrink-0 text-muted-foreground hover:text-foreground" />
          <span className="h-4 w-px bg-border" aria-hidden="true" />
          <h1 className="mr-auto min-w-0 truncate text-[16px] font-semibold tracking-[-0.02em] text-foreground sm:text-[17px]">
            {title}
          </h1>
          <CommandPalette />
          <AssistantWidget />
          <ThemeToggle collapsed />
        </header>

        <main
          id="workspace"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 outline-none sm:px-6 sm:py-7 xl:px-8"
        >
          <div className={cn("mx-auto min-w-0", wide ? "max-w-[1440px]" : "max-w-[1200px]")}>
            {(actions || subtitle) && (
              <div className="page-intro mb-6 flex flex-wrap items-center justify-between gap-3">
                {subtitle && (
                  <p className="min-w-48 flex-1 text-sm leading-relaxed text-muted-foreground">
                    {subtitle}
                  </p>
                )}
                {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
              </div>
            )}
            {children}
          </div>
        </main>

        <footer className="no-print mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-4 py-3.5 text-xs text-muted-foreground sm:px-6">
          <p className="flex items-center gap-2">
            <ShieldCheck className="size-3.5 shrink-0 text-primary" />
            <span>Research and education only. {DISCLAIMER}</span>
          </p>
          <div className="flex items-center gap-5">
            <Link to="/privacy" className="hover:text-foreground">
              Privacy policy
            </Link>
            <Link to="/terms" className="hover:text-foreground">
              Terms of use
            </Link>
          </div>
        </footer>
      </div>
    </SidebarProvider>
  );
}
