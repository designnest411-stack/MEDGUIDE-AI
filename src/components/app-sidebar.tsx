import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  BookOpen,
  FileText,
  FlaskConical,
  Network,
  ScanLine,
  LayoutDashboard,
  Microscope,
  MessagesSquare,
  Pill,
  ScanEye,
  Settings,
  Stethoscope,
  History,
  UsersRound,
  X,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Brand } from "./brand";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const sections = [
  {
    title: "Workspace",
    links: [
      ["Dashboard", "/dashboard", LayoutDashboard],
      ["Case workbench", "/consultation", Stethoscope],
      ["Patients", "/patient", UsersRound],
      ["Timeline", "/timeline", History],
      ["Reports", "/reports", FileText],
    ],
  },
  {
    title: "Clinical tools",
    links: [
      ["Literature search", "/literature", BookOpen],
      ["Drug safety", "/drugs", Pill],
      ["Chest X-ray", "/imaging", ScanLine],
      ["Knowledge graph", "/graph", Network],
      ["Reference cases", "/cases", Microscope],
    ],
  },
  {
    title: "Review",
    links: [
      ["Agent activity", "/pipeline", Activity],
      ["Evidence audit", "/explainability", ScanEye],
      ["Research", "/research", FlaskConical],
      ["Ask MedGuide", "/assistant", MessagesSquare],
    ],
  },
] as const;

export function AppSidebar() {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const compact = state === "collapsed" && !isMobile;
  const path = useRouterState({ select: (r) => r.location.pathname });
  const user = auth.currentUser;
  const name = user?.displayName || user?.email || "Clinician";
  const close = () => setOpenMobile(false);

  return (
    <Sidebar collapsible="icon" className="no-print border-r border-sidebar-border">
      <SidebarHeader className="h-14 flex-row items-center justify-between border-b border-sidebar-border/70 px-4 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2">
        <Link to="/dashboard" onClick={close} className="inline-flex items-center">
          <Brand compact={compact} />
        </Link>
        {isMobile && (
          <button
            type="button"
            onClick={close}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        )}
      </SidebarHeader>

      <SidebarContent className="px-2.5 py-3 group-data-[collapsible=icon]:overflow-y-auto">
        <nav aria-label="Workspace navigation" className="space-y-4">
          {sections.map((section) => (
            <div key={section.title}>
              {!compact && (
                <p className="px-2.5 pb-1.5 text-[11px] font-semibold tracking-[0.01em] text-muted-foreground/85">
                  {section.title}
                </p>
              )}
              <SidebarMenu className="gap-0.5">
                {section.links.map(([title, url, Icon]) => {
                  const active = path === url || path.startsWith(url + "/");
                  return (
                    <SidebarMenuItem key={url}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={title}
                        className={cn(
                          "relative h-9 gap-2.5 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors duration-150",
                          active
                            ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:rounded-r-full before:bg-primary"
                            : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                        )}
                      >
                        <Link
                          to={url}
                          onClick={close}
                          aria-label={title}
                          aria-current={active ? "page" : undefined}
                        >
                          <Icon
                            className={cn(
                              "size-[17px] shrink-0",
                              active ? "text-primary" : "opacity-80",
                            )}
                            strokeWidth={active ? 2.1 : 1.75}
                          />
                          {!compact && <span className="truncate">{title}</span>}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </div>
          ))}
        </nav>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/80 p-2.5">
        <Link
          to="/settings"
          title="Workspace settings"
          aria-label="Workspace settings"
          onClick={close}
          className={cn(
            "flex min-w-0 items-center gap-2.5 rounded-lg p-2 transition-colors hover:bg-sidebar-accent/70 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-1.5",
            path === "/settings" && "bg-sidebar-accent text-sidebar-accent-foreground",
          )}
        >
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt=""
              className="size-8 shrink-0 rounded-full object-cover ring-1 ring-border"
            />
          ) : (
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-xs font-semibold text-primary ring-1 ring-primary/15">
              {name.charAt(0).toUpperCase()}
            </span>
          )}
          {!compact && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-tight text-foreground">
                  {name}
                </p>
                <p className="text-[11px] text-muted-foreground">Settings</p>
              </div>
              <Settings className="size-4 shrink-0 text-muted-foreground" />
            </>
          )}
        </Link>
      </SidebarFooter>
    </Sidebar>
  );
}
