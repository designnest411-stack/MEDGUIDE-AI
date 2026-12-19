import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Activity,
  BookOpen,
  FileText,
  FlaskConical,
  History,
  LayoutDashboard,
  MessagesSquare,
  Microscope,
  Moon,
  Network,
  Pill,
  ScanEye,
  ScanLine,
  Search,
  Settings,
  Stethoscope,
  Sun,
  UsersRound,
} from "lucide-react";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useTheme } from "@/components/theme-provider";

const NAV_GROUPS = [
  {
    heading: "Workspace",
    items: [
      { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard, keywords: "home overview" },
      {
        label: "Case workbench",
        to: "/consultation",
        icon: Stethoscope,
        keywords: "consult diagnosis differential",
      },
      { label: "Patients", to: "/patient", icon: UsersRound, keywords: "directory intake roster" },
      { label: "Timeline", to: "/timeline", icon: History, keywords: "events trajectory history" },
      { label: "Reports", to: "/reports", icon: FileText, keywords: "pdf export ehr summary" },
    ],
  },
  {
    heading: "Clinical tools",
    items: [
      {
        label: "Literature search",
        to: "/literature",
        icon: BookOpen,
        keywords: "pubmed europe pmc trials",
      },
      {
        label: "Drug safety",
        to: "/drugs",
        icon: Pill,
        keywords: "rxnorm fda interactions allergy",
      },
      {
        label: "Chest X-ray",
        to: "/imaging",
        icon: ScanLine,
        keywords: "radiograph saliency vision",
      },
      {
        label: "Knowledge graph",
        to: "/graph",
        icon: Network,
        keywords: "mesh icd10 ontology conditions",
      },
      {
        label: "Reference cases",
        to: "/cases",
        icon: Microscope,
        keywords: "vignettes similarity teaching",
      },
    ],
  },
  {
    heading: "Review & assistant",
    items: [
      {
        label: "Agent activity",
        to: "/pipeline",
        icon: Activity,
        keywords: "dag pipeline status telemetry",
      },
      {
        label: "Evidence audit",
        to: "/explainability",
        icon: ScanEye,
        keywords: "trace citations confidence",
      },
      {
        label: "Research benchmarks",
        to: "/research",
        icon: FlaskConical,
        keywords: "paper evaluation vignettes",
      },
      {
        label: "Ask MedGuide",
        to: "/assistant",
        icon: MessagesSquare,
        keywords: "chat copilot guide",
      },
      { label: "Settings", to: "/settings", icon: Settings, keywords: "profile theme data" },
    ],
  },
] as const;

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { resolvedTheme, toggleTheme } = useTheme();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const go = (to: string) => {
    setOpen(false);
    void navigate({ to });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Quick navigation"
        className="hidden h-9 w-56 items-center justify-between gap-2 rounded-lg border border-border bg-surface-subtle/70 px-3 text-xs text-muted-foreground hover:border-primary/35 hover:bg-card hover:text-foreground md:inline-flex"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="size-3.5 shrink-0" />
          <span>Jump to tool…</span>
        </span>
        <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
          Ctrl K
        </kbd>
      </button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Search workspace modules and actions…" />
        <CommandList>
          <CommandEmpty>No matching clinical module found.</CommandEmpty>
          {NAV_GROUPS.map((group) => (
            <CommandGroup key={group.heading} heading={group.heading}>
              {group.items.map((item) => (
                <CommandItem
                  key={item.to}
                  value={`${item.label} ${item.keywords}`}
                  onSelect={() => go(item.to)}
                  className="gap-2.5"
                >
                  <item.icon className="size-4 text-primary" />
                  <span>{item.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          <CommandSeparator />
          <CommandGroup heading="Preferences">
            <CommandItem
              value="toggle theme dark light appearance"
              onSelect={() => {
                toggleTheme();
                setOpen(false);
              }}
              className="gap-2.5"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="size-4 text-warning" />
              ) : (
                <Moon className="size-4 text-primary" />
              )}
              <span>Switch to {resolvedTheme === "dark" ? "light" : "dark"} theme</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
