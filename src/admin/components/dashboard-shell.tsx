import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  CalendarDays,
  CheckSquare,
  FolderKanban,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Mark } from "@/components/site/mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  ADMIN_NAV_ITEMS,
  getNavItem,
  type AdminRoute,
} from "../lib/routes";

const SIDEBAR_STORAGE_KEY = "inlay.admin.sidebarCollapsed";

const NAV_ICONS: Record<AdminRoute, LucideIcon> = {
  home: LayoutDashboard,
  clients: Users,
  projects: FolderKanban,
  tasks: CheckSquare,
  meetings: CalendarDays,
  money: IndianRupee,
};

function readCollapsedPreference(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveCollapsedPreference(collapsed: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Ignore storage failures.
  }
}

export interface DashboardShellUser {
  initials: string;
  name: string;
  role: string;
}

interface DashboardShellProps {
  route: AdminRoute;
  user: DashboardShellUser;
  sampleDataMode?: boolean;
  badgeCounts?: Partial<Record<AdminRoute, number>>;
  searchQuery: string;
  searchResultsSlot?: ReactNode;
  contentOverlay?: ReactNode;
  onSearchChange: (value: string) => void;
  onNavigate: (route: AdminRoute) => void;
  onPrefetchRoute?: (route: AdminRoute) => void;
  onPrimaryAction: (route: AdminRoute) => void;
  onChangePassword: () => void;
  onLogout: () => void;
  children: ReactNode;
}

export function DashboardShell({
  route,
  user,
  sampleDataMode = false,
  badgeCounts,
  searchQuery,
  searchResultsSlot,
  contentOverlay,
  onSearchChange,
  onNavigate,
  onPrefetchRoute,
  onPrimaryAction,
  onChangePassword,
  onLogout,
  children,
}: DashboardShellProps) {
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsedPreference);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();
  const current = getNavItem(route);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      saveCollapsedPreference(next);
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (event.key === "/" && !isTyping && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "Escape" && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const handleSelectRoute = (next: AdminRoute) => {
    setMobileMenuOpen(false);
    onNavigate(next);
  };

  return (
    <div className="admin-root flex min-h-svh w-full bg-background text-foreground">
      {/* Desktop side menu (black) */}
      <aside
        aria-label="Admin navigation"
        className={cn(
          "on-black hidden shrink-0 flex-col border-r border-border bg-background text-foreground transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-svh",
          collapsed ? "w-[84px]" : "w-[264px]",
        )}
      >
        {/* Brand */}
        <div
          className={cn(
            "flex items-center gap-3 border-b border-border px-4 py-5",
            collapsed && "justify-center px-2",
          )}
        >
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              handleSelectRoute("home");
            }}
            aria-label="Inlay Admin Home"
            className="flex min-h-11 min-w-11 items-center gap-3 text-foreground"
          >
            <Mark className="h-9 w-9 shrink-0" />
            {!collapsed ? (
              <span className="flex flex-col leading-tight">
                <span className="text-lg font-extrabold tracking-tight">Inlay</span>
                <span className="text-xs font-medium text-muted-foreground">
                  Team workspace
                </span>
              </span>
            ) : null}
          </a>
        </div>

        {/* Primary menu items */}
        <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-5">
          <ul className="flex flex-col gap-1.5" role="list">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = NAV_ICONS[item.id];
              const isActive = item.id === route;
              return (
                <li key={item.id}>
                  <a
                    href={item.href}
                    onPointerEnter={() => onPrefetchRoute?.(item.id)}
                    onTouchStart={() => onPrefetchRoute?.(item.id)}
                    onFocus={() => onPrefetchRoute?.(item.id)}
                    onClick={(e) => {
                      e.preventDefault();
                      handleSelectRoute(item.id);
                    }}
                    aria-current={isActive ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "admin-nav-item flex w-full items-center gap-3 px-3 text-sm font-semibold",
                      collapsed && "justify-center px-0",
                      isActive
                        ? "bg-white text-black"
                        : "text-foreground hover:bg-muted",
                    )}
                  >
                    <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                    {!collapsed ? (
                      <>
                        <span className="flex-1 truncate">{item.label}</span>
                        {(badgeCounts?.[item.id] ?? item.badgeCount) !== undefined &&
                        (badgeCounts?.[item.id] ?? item.badgeCount)! > 0 ? (
                          <span
                            className={cn(
                              "inline-flex min-w-6 items-center justify-center px-1.5 py-0.5 text-xs font-bold tabular-nums",
                              isActive
                                ? "bg-black text-white"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            {badgeCounts?.[item.id] ?? item.badgeCount}
                          </span>
                        ) : null}
                      </>
                    ) : null}
                  </a>
                </li>
              );
            })}
          </ul>

          {/* Account group */}
          <div className="mt-auto space-y-2 border-t border-border pt-4">
            {!collapsed ? (
              <p className="px-3 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                Account
              </p>
            ) : null}
            <ul className="flex flex-col gap-1" role="list">
              <li>
                <button
                  type="button"
                  onClick={onChangePassword}
                  title={collapsed ? "Change password" : undefined}
                  className={cn(
                    "admin-nav-item flex w-full cursor-pointer items-center gap-3 px-3 text-left text-sm font-semibold text-foreground hover:bg-muted",
                    collapsed && "justify-center px-0",
                  )}
                >
                  <KeyRound aria-hidden="true" className="h-5 w-5 shrink-0" />
                  {!collapsed ? <span>Change password</span> : null}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onLogout}
                  title={collapsed ? "Log out" : undefined}
                  className={cn(
                    "admin-nav-item flex w-full cursor-pointer items-center gap-3 px-3 text-left text-sm font-semibold text-foreground hover:bg-muted",
                    collapsed && "justify-center px-0",
                  )}
                >
                  <LogOut aria-hidden="true" className="h-5 w-5 shrink-0" />
                  {!collapsed ? <span>Log out</span> : null}
                </button>
              </li>
            </ul>
          </div>
        </nav>

        {/* Bottom user + collapse toggle */}
        <div
          className={cn(
            "flex items-center gap-3 border-t border-border px-3 py-4",
            collapsed && "flex-col gap-2 px-2",
          )}
        >
          <div
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center bg-white text-sm font-extrabold text-black"
            style={{ borderRadius: "0 14px 0 0" }}
          >
            {user.initials}
          </div>
          {!collapsed ? (
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-bold">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.role}</p>
            </div>
          ) : null}
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand side menu" : "Collapse side menu"}
            aria-expanded={!collapsed}
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border border-border text-foreground transition-colors hover:bg-white hover:text-black"
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" className="h-5 w-5" />
            ) : (
              <PanelLeftClose aria-hidden="true" className="h-5 w-5" />
            )}
          </button>
        </div>
      </aside>

      {/* Main content area (white) */}
      <div className="on-white flex min-w-0 flex-1 flex-col bg-background text-foreground">
        {/* Mobile top bar (< lg) */}
        <div className="on-black flex items-center justify-between gap-3 border-b border-border bg-background px-4 py-3 text-foreground lg:hidden">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              handleSelectRoute("home");
            }}
            className="flex min-h-11 items-center gap-2.5 text-foreground"
            aria-label="Inlay Admin Home"
          >
            <Mark className="h-7 w-7 shrink-0" />
            <span className="text-base font-extrabold tracking-tight">Inlay</span>
          </a>
          <div className="flex items-center gap-2">
            {import.meta.env.DEV && sampleDataMode ? (
              <span className="border border-white px-2 py-1 text-[11px] font-bold uppercase tracking-[0.08em]">
                SAMPLE DATA
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="admin-mobile-menu"
              className="flex h-11 w-11 cursor-pointer items-center justify-center border-2 border-white text-white"
            >
              <Menu aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Desktop & mobile workspace top bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-foreground bg-background px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <nav aria-label="Breadcrumb" className="truncate text-sm font-semibold sm:text-base">
              <span className="text-muted-foreground">Inlay</span>
              <span aria-hidden="true" className="mx-2 text-muted-foreground">
                /
              </span>
              <span className="font-bold text-foreground">{current.label}</span>
            </nav>
            {import.meta.env.DEV && sampleDataMode ? (
              <span className="hidden border-2 border-foreground bg-foreground px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-[0.08em] text-background lg:inline-flex">
                SAMPLE DATA
              </span>
            ) : null}
          </div>

          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto sm:flex-nowrap">
            <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
              <label htmlFor="admin-global-search" className="sr-only">
                Search workspace
              </label>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                ref={searchRef}
                id="admin-global-search"
                type="search"
                autoComplete="off"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search…  (/)"
                className="admin-search-input pl-9 pr-3"
              />
              {searchResultsSlot}
            </div>
            <Button
              type="button"
              onClick={() => onPrimaryAction(route)}
              className="admin-btn-compact shrink-0 whitespace-nowrap"
            >
              {current.primaryAction}
            </Button>
          </div>
        </header>

        <div className="relative flex min-w-0 flex-1 flex-col">
          {contentOverlay}
          <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
            {children}
          </main>
        </div>
      </div>

      {/* Full-screen black mobile menu (styled like ImmersiveFullscreenNav) */}
      <AnimatePresence>
        {mobileMenuOpen ? (
          <motion.div
            id="admin-mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation menu"
            className="on-black fixed inset-0 z-[95] flex flex-col justify-between overflow-y-auto bg-background px-5 py-4 text-foreground lg:hidden"
            initial={
              reduce
                ? { opacity: 1 }
                : { clipPath: "inset(0% 0% 100% 0%)" }
            }
            animate={
              reduce
                ? { opacity: 1 }
                : { clipPath: "inset(0% 0% 0% 0%)" }
            }
            exit={
              reduce
                ? { opacity: 0 }
                : { clipPath: "inset(0% 0% 100% 0%)" }
            }
            transition={{ duration: reduce ? 0 : 0.35, ease: [0.76, 0, 0.24, 1] }}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5">
                <Mark className="h-8 w-8" />
                <span className="flex flex-col leading-tight">
                  <span className="text-base font-extrabold tracking-tight">Inlay</span>
                  <span className="text-xs text-muted-foreground">Team workspace</span>
                </span>
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-11 w-11 cursor-pointer items-center justify-center border-2 border-white text-white"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>

            <nav className="my-8 flex flex-col gap-2">
              {ADMIN_NAV_ITEMS.map((item) => {
                const isActive = item.id === route;
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    onPointerEnter={() => onPrefetchRoute?.(item.id)}
                    onTouchStart={() => onPrefetchRoute?.(item.id)}
                    onFocus={() => onPrefetchRoute?.(item.id)}
                    onClick={(e) => {
                      e.preventDefault();
                      handleSelectRoute(item.id);
                    }}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "admin-menu-display flex min-h-11 items-center justify-between px-3 py-2",
                      isActive
                        ? "admin-nav-active bg-white text-black"
                        : "text-white",
                    )}
                  >
                    <span>{item.label}</span>
                    {(badgeCounts?.[item.id] ?? item.badgeCount) !== undefined &&
                    (badgeCounts?.[item.id] ?? item.badgeCount)! > 0 ? (
                      <span
                        className={cn(
                          "px-2.5 py-0.5 text-base font-bold tabular-nums",
                          isActive
                            ? "bg-black text-white"
                            : "border border-border text-muted-foreground",
                        )}
                      >
                        {badgeCounts?.[item.id] ?? item.badgeCount}
                      </span>
                    ) : null}
                  </a>
                );
              })}
            </nav>

            <div className="space-y-4 border-t border-border pt-5">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                Account
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onChangePassword();
                  }}
                  className="btn btn-line admin-btn-compact flex-1"
                >
                  <KeyRound aria-hidden="true" className="h-4 w-4" />
                  <span>Change password</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onLogout();
                  }}
                  className="btn btn-solid admin-btn-compact flex-1"
                >
                  <LogOut aria-hidden="true" className="h-4 w-4" />
                  <span>Log out</span>
                </button>
              </div>
              <div className="flex items-center gap-3 pt-2">
                <div
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center bg-white text-sm font-extrabold text-black"
                  style={{ borderRadius: "0 14px 0 0" }}
                >
                  {user.initials}
                </div>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-sm font-bold">{user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.role}</p>
                </div>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
