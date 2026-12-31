import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import { Mark } from "@/components/site/mark";
import { Card, CardContent } from "@/components/ui/card";
import { adminApi, type ClientDto, type ProjectDto, type TeamUserOption } from "./api";
import { AdminIntro } from "./components/admin-chrome";
import { DashboardShell } from "./components/dashboard-shell";
import { GlobalSearchDropdown } from "./components/global-search";
import {
  SCREEN_TRANSITION_CONFIG,
  ScreenTransitionContent,
  ScreenTransitionOverlay,
  type TransitionPhase,
} from "./components/screen-transition";
import { KitLoadingBlock } from "./components/state-panels";
import { UndoToast, type UndoToastItem } from "./components/undo-toast";
import {
  WorkspaceProvider,
  type ResourceKind,
  type ScreenIntent,
} from "./context/workspace-context";
import { fetchMe, logoutRequest, type AuthUser } from "./lib/auth-api";
import { getInitials, readAdminRoute, type AdminRoute } from "./lib/routes";
import {
  ChangePasswordForm,
  ForcedPasswordChangeScreen,
} from "./screens/change-password-screen";
import { LoginScreen } from "./screens/login-screen";

// Screen module loaders — cached so hover/touch prefetch guarantees instant swaps.
const SCREEN_LOADERS: Record<
  AdminRoute,
  () => Promise<{ default: React.ComponentType }>
> = {
  home: () => import("./screens/home-screen"),
  clients: () => import("./screens/clients-screen"),
  projects: () => import("./screens/projects-screen"),
  tasks: () => import("./screens/tasks-screen"),
  meetings: () => import("./screens/meetings-screen"),
  money: () => import("./screens/money-screen"),
};

const screenLoadPromises = new Map<
  AdminRoute,
  Promise<{ default: React.ComponentType }>
>();

function preloadScreen(route: AdminRoute): Promise<{ default: React.ComponentType }> {
  let promise = screenLoadPromises.get(route);
  if (!promise) {
    promise = SCREEN_LOADERS[route]();
    promise.catch(() => {
      // Allow retrying on failure.
      screenLoadPromises.delete(route);
    });
    screenLoadPromises.set(route, promise);
  }
  return promise;
}

// Lazy-load each screen so its code only downloads when opened (or prefetched).
const HomeScreen = lazy(() => preloadScreen("home"));
const ClientsScreen = lazy(() => preloadScreen("clients"));
const ProjectsScreen = lazy(() => preloadScreen("projects"));
const TasksScreen = lazy(() => preloadScreen("tasks"));
const MeetingsScreen = lazy(() => preloadScreen("meetings"));
const MoneyScreen = lazy(() => preloadScreen("money"));

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

// Dev-only component kit route (/admin#kit). Excluded from production builds.
const DevKitScreen = import.meta.env.DEV
  ? lazy(() =>
      import("./screens/kit-screen").then((mod) => ({ default: mod.KitScreen })),
    )
  : null;

interface UndoTarget extends UndoToastItem {
  resource: ResourceKind;
  recordId: string;
  onRestored?: () => void;
}

function ScreenFallback({ label }: { label: string }) {
  return (
    <div className="mx-auto w-full max-w-6xl py-4">
      <KitLoadingBlock label={`Loading ${label}…`} rows={5} />
    </div>
  );
}

export default function AdminApp() {
  const [authStatus, setAuthStatus] = useState<
    "checking" | "signed_out" | "signed_in"
  >("checking");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [pendingRoute, setPendingRoute] = useState<AdminRoute | null>(null);
  const [isKit, setIsKit] = useState(
    () => import.meta.env.DEV && window.location.hash === "#kit",
  );
  // activeRoute updates immediately for side menu & top bar.
  // renderedRoute swaps ONLY while the content area is fully covered.
  const [activeRoute, setActiveRoute] = useState<AdminRoute>(() =>
    readAdminRoute(window.location.hash),
  );
  const [renderedRoute, setRenderedRoute] = useState<AdminRoute>(() =>
    readAdminRoute(window.location.hash),
  );
  const [transitionPhase, setTransitionPhase] = useState<TransitionPhase>("idle");
  const phaseRef = useRef<TransitionPhase>("idle");
  phaseRef.current = transitionPhase;
  const activeRouteRef = useRef<AdminRoute>(activeRoute);
  activeRouteRef.current = activeRoute;
  const targetRouteRef = useRef<AdminRoute>(activeRoute);
  const transitionGenRef = useRef(0);
  const coverTimerRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  // Shared lookup caches & cross-screen state
  const [teamUsers, setTeamUsers] = useState<TeamUserOption[]>([]);
  const [clients, setClients] = useState<ClientDto[]>([]);
  const [projects, setProjects] = useState<ProjectDto[]>([]);
  const [newEnquiriesCount, setNewEnquiriesCount] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [intent, setIntent] = useState<ScreenIntent | null>(null);
  const intentCounterRef = useRef(1);
  const undoCounterRef = useRef(1);
  const [undoItem, setUndoItem] = useState<UndoTarget | null>(null);

  const clearTransitionTimers = useCallback(() => {
    if (coverTimerRef.current !== null) {
      window.clearTimeout(coverTimerRef.current);
      coverTimerRef.current = null;
    }
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTransitionTimers(), [clearTransitionTimers]);

  const finishSwapAndReveal = useCallback(
    async (gen: number) => {
      const target = targetRouteRef.current;
      const startedHoldAt = performance.now();
      // Wait for the lazy chunk if it is not yet loaded — never reveal a blank screen.
      try {
        await preloadScreen(target);
      } catch {
        // Let React surface error gracefully if chunk genuinely failed.
      }
      if (transitionGenRef.current !== gen) return;

      // Keep the white Inlay mark calmly visible for a brief moment if the chunk was already cached.
      const elapsed = performance.now() - startedHoldAt;
      const remainingHold = Math.max(0, SCREEN_TRANSITION_CONFIG.markHoldMs - elapsed);
      if (remainingHold > 0) {
        await new Promise<void>((resolve) => {
          coverTimerRef.current = window.setTimeout(() => {
            coverTimerRef.current = null;
            resolve();
          }, remainingHold);
        });
        if (transitionGenRef.current !== gen) return;
      }

      // If user clicked another item while awaiting the chunk, load the latest one first.
      if (targetRouteRef.current !== target) {
        void finishSwapAndReveal(gen);
        return;
      }

      setRenderedRoute(target);
      try {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      } catch {
        window.scrollTo(0, 0);
      }

      // Give React two animation frames to paint the new screen under the opaque cover.
      rafRef.current = window.requestAnimationFrame(() => {
        if (transitionGenRef.current !== gen) return;
        rafRef.current = window.requestAnimationFrame(() => {
          if (transitionGenRef.current !== gen) return;
          setTransitionPhase("revealing");
          revealTimerRef.current = window.setTimeout(() => {
            if (transitionGenRef.current !== gen) return;
            setTransitionPhase("idle");
            revealTimerRef.current = null;
          }, SCREEN_TRANSITION_CONFIG.revealMs);
        });
      });
    },
    [],
  );

  const startTransitionTo = useCallback(
    (next: AdminRoute, updateHash: boolean) => {
      // Do not animate when clicking the screen the user is already on.
      if (next === activeRouteRef.current && phaseRef.current === "idle") {
        return;
      }

      // Always switch the active nav highlight & breadcrumb immediately.
      setActiveRoute(next);
      activeRouteRef.current = next;
      targetRouteRef.current = next;
      void preloadScreen(next);

      if (updateHash) {
        const nextHash = `#${next}`;
        if (window.location.hash !== nextHash) {
          window.location.hash = nextHash;
        }
      }

      // Reduced motion: simple 150 ms opacity fade.
      if (prefersReducedMotion()) {
        clearTransitionTimers();
        const gen = ++transitionGenRef.current;
        setTransitionPhase("reduced_out");
        coverTimerRef.current = window.setTimeout(async () => {
          if (transitionGenRef.current !== gen) return;
          try {
            await preloadScreen(targetRouteRef.current);
          } catch {}
          if (transitionGenRef.current !== gen) return;
          setRenderedRoute(targetRouteRef.current);
          window.scrollTo(0, 0);
          rafRef.current = window.requestAnimationFrame(() => {
            if (transitionGenRef.current !== gen) return;
            setTransitionPhase("reduced_in");
            revealTimerRef.current = window.setTimeout(() => {
              if (transitionGenRef.current !== gen) return;
              setTransitionPhase("idle");
            }, SCREEN_TRANSITION_CONFIG.reducedFadeMs);
          });
        }, SCREEN_TRANSITION_CONFIG.reducedFadeMs);
        return;
      }

      const currentPhase = phaseRef.current;

      // Fast click while already covering or covered: retarget smoothly without restarting!
      if (
        currentPhase === "mount_cover" ||
        currentPhase === "covering" ||
        currentPhase === "covered"
      ) {
        return;
      }

      clearTransitionTimers();
      const gen = ++transitionGenRef.current;

      // Fast click while revealing: smoothly reverse back to covered (no blink/reset).
      if (currentPhase === "revealing") {
        setTransitionPhase("covering");
        coverTimerRef.current = window.setTimeout(() => {
          if (transitionGenRef.current !== gen) return;
          setTransitionPhase("covered");
          coverTimerRef.current = null;
          void finishSwapAndReveal(gen);
        }, SCREEN_TRANSITION_CONFIG.coverMs);
        return;
      }

      // Normal transition from idle: mount at 0% clip-path for 1 frame, then grow to 155%.
      setTransitionPhase("mount_cover");
      rafRef.current = window.requestAnimationFrame(() => {
        if (transitionGenRef.current !== gen) return;
        rafRef.current = window.requestAnimationFrame(() => {
          if (transitionGenRef.current !== gen) return;
          setTransitionPhase("covering");
          coverTimerRef.current = window.setTimeout(() => {
            if (transitionGenRef.current !== gen) return;
            setTransitionPhase("covered");
            coverTimerRef.current = null;
            void finishSwapAndReveal(gen);
          }, SCREEN_TRANSITION_CONFIG.coverMs);
        });
      });
    },
    [clearTransitionTimers, finishSwapAndReveal],
  );

  const navigate = useCallback(
    (next: AdminRoute) => {
      startTransitionTo(next, true);
    },
    [startTransitionTo],
  );

  const clearPrivateState = useCallback(() => {
    setPasswordOpen(false);
    setSearchQuery("");
    setBanner(null);
    setUndoItem(null);
    setIntent(null);
    setTeamUsers([]);
    setClients([]);
    setProjects([]);
    setNewEnquiriesCount(0);
    setUser(null);
  }, []);

  const handleSessionExpired = useCallback(() => {
    setPendingRoute(activeRouteRef.current);
    clearTransitionTimers();
    setTransitionPhase("idle");
    clearPrivateState();
    setSessionMessage("Your session ended. Log in again to continue.");
    setAuthStatus("signed_out");
  }, [clearPrivateState, clearTransitionTimers]);

  const refreshLookups = useCallback(async () => {
    const [uRes, cRes, pRes, eRes] = await Promise.all([
      adminApi.users.list(),
      adminApi.clients.list({ pageSize: 50, sortBy: "business_name", sortDir: "asc" }),
      adminApi.projects.list({ pageSize: 50, sortBy: "name", sortDir: "asc" }),
      adminApi.enquiries.list(),
    ]);
    if (
      (!uRes.ok && uRes.status === 401) ||
      (!cRes.ok && cRes.status === 401) ||
      (!pRes.ok && pRes.status === 401) ||
      (!eRes.ok && eRes.status === 401)
    ) {
      handleSessionExpired();
      return;
    }
    if (uRes.ok) setTeamUsers(uRes.data.items);
    if (cRes.ok) setClients(cRes.data.items);
    if (pRes.ok) setProjects(pRes.data.items);
    if (eRes.ok) setNewEnquiriesCount(eRes.data.count);
  }, [handleSessionExpired]);

  const bumpRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  // Check active session on mount.
  useEffect(() => {
    if (import.meta.env.DEV && window.location.hash === "#kit") {
      setAuthStatus("signed_out");
      return;
    }
    let active = true;
    const initialRoute = readAdminRoute(window.location.hash);
    fetchMe().then((result) => {
      if (!active) return;
      if (result.ok) {
        setUser(result.data.user);
        setAuthStatus("signed_in");
      } else {
        setPendingRoute(initialRoute);
        setUser(null);
        setAuthStatus("signed_out");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Load lookups once signed in and allowed past forced password change.
  useEffect(() => {
    if (authStatus !== "signed_in" || !user || user.mustChangePassword) return;
    void refreshLookups();
  }, [authStatus, user, refreshLookups]);

  // Auto-refresh when the user returns to this tab.
  useEffect(() => {
    if (authStatus !== "signed_in" || !user || user.mustChangePassword) return;
    let lastRefreshAt = Date.now();
    const maybeRefresh = () => {
      const now = Date.now();
      if (now - lastRefreshAt < 1500) return;
      lastRefreshAt = now;
      void refreshLookups();
      bumpRefresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") maybeRefresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", maybeRefresh);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", maybeRefresh);
    };
  }, [authStatus, user, refreshLookups, bumpRefresh]);

  useEffect(() => {
    const onHashChange = () => {
      if (import.meta.env.DEV && window.location.hash === "#kit") {
        setIsKit(true);
        return;
      }
      setIsKit(false);
      const next = readAdminRoute(window.location.hash);
      if (next !== activeRouteRef.current) {
        startTransitionTo(next, false);
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [startTransitionTo]);

  useEffect(() => {
    if (!passwordOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPasswordOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [passwordOpen]);

  const showBanner = useCallback((message: string) => {
    setBanner(message);
  }, []);

  const navigateWithIntent = useCallback(
    (next: Omit<ScreenIntent, "token">) => {
      intentCounterRef.current += 1;
      setIntent({ ...next, token: intentCounterRef.current });
      navigate(next.route);
    },
    [navigate],
  );

  const clearIntent = useCallback(() => {
    setIntent(null);
  }, []);

  const archiveWithUndo = useCallback(
    async (
      resource: ResourceKind,
      id: string,
      label: string,
      onDone?: () => void,
    ) => {
      const api = adminApi[resource];
      const res = await api.archive(id);
      if (!res.ok) {
        if (res.status === 401) {
          handleSessionExpired();
          return;
        }
        setBanner(`Could not archive "${label}": ${res.message}`);
        return;
      }
      onDone?.();
      await refreshLookups();
      bumpRefresh();
      undoCounterRef.current += 1;
      setUndoItem({
        id: undoCounterRef.current,
        resource,
        recordId: id,
        label: `Archived "${label}"`,
        onRestored: onDone,
      });
    },
    [handleSessionExpired, refreshLookups, bumpRefresh],
  );

  const handleUndo = useCallback(async () => {
    if (!undoItem) return;
    const target = undoItem;
    setUndoItem((curr) => (curr ? { ...curr, undoing: true } : null));
    const res = await adminApi[target.resource].restore(target.recordId);
    if (!res.ok) {
      setUndoItem(null);
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      setBanner(`Could not undo archive: ${res.message}`);
      return;
    }
    setUndoItem(null);
    await refreshLookups();
    bumpRefresh();
    target.onRestored?.();
    setBanner("Restored.");
  }, [undoItem, handleSessionExpired, refreshLookups, bumpRefresh]);

  const dismissUndo = useCallback(() => {
    setUndoItem(null);
  }, []);

  const handleLoginSuccess = useCallback(
    (signedInUser: AuthUser) => {
      setUser(signedInUser);
      setSessionMessage(null);
      setAuthStatus("signed_in");
      if (pendingRoute) {
        setActiveRoute(pendingRoute);
        setRenderedRoute(pendingRoute);
        window.location.hash = `#${pendingRoute}`;
        setPendingRoute(null);
      } else if (!window.location.hash || window.location.hash === "#kit") {
        setActiveRoute("home");
        setRenderedRoute("home");
        window.location.hash = "#home";
      }
    },
    [pendingRoute],
  );

  const handleLogout = useCallback(async () => {
    await logoutRequest();
    clearPrivateState();
    setSessionMessage(null);
    setAuthStatus("signed_out");
  }, [clearPrivateState]);

  const handlePrimaryAction = useCallback(
    (activeRoute: AdminRoute) => {
      if (activeRoute === "home") {
        navigateWithIntent({ route: "clients", kind: "create" });
        return;
      }
      navigateWithIntent({ route: activeRoute, kind: "create" });
    },
    [navigateWithIntent],
  );

  const workspaceValue = useMemo(
    () =>
      user
        ? {
            currentUser: user,
            teamUsers,
            clients,
            projects,
            refreshTick,
            intent,
            clearIntent,
            navigateWithIntent,
            refreshLookups,
            bumpRefresh,
            onUnauthorized: handleSessionExpired,
            archiveWithUndo,
            showBanner,
          }
        : null,
    [
      user,
      teamUsers,
      clients,
      projects,
      refreshTick,
      intent,
      clearIntent,
      navigateWithIntent,
      refreshLookups,
      bumpRefresh,
      handleSessionExpired,
      archiveWithUndo,
      showBanner,
    ],
  );

  // Dev-only component kit route (/admin#kit). Eliminated in production builds.
  if (import.meta.env.DEV && isKit && DevKitScreen) {
    return (
      <Suspense fallback={<ScreenFallback label="component kit" />}>
        <DevKitScreen />
      </Suspense>
    );
  }

  if (authStatus === "checking") {
    return (
      <main className="on-black admin-root flex min-h-svh items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
          <Mark className="h-12 w-12 text-white" />
          <p className="text-sm font-semibold text-muted-foreground">
            Checking session…
          </p>
        </div>
      </main>
    );
  }

  if (authStatus === "signed_out" || !user || !workspaceValue) {
    return (
      <LoginScreen
        onSuccess={handleLoginSuccess}
        sessionMessage={sessionMessage}
      />
    );
  }

  if (user.mustChangePassword) {
    return (
      <ForcedPasswordChangeScreen
        user={user}
        onSuccess={(updated) => setUser(updated)}
        onLogout={handleLogout}
        onUnauthorized={handleSessionExpired}
      />
    );
  }

  return (
    <WorkspaceProvider value={workspaceValue}>
      <AdminIntro />
      <DashboardShell
        route={activeRoute}
        badgeCounts={{ clients: newEnquiriesCount }}
        user={{
          initials: getInitials(user.name),
          name: user.name,
          role: user.roleTitle,
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onPrefetchRoute={(target) => {
          void preloadScreen(target);
        }}
        contentOverlay={<ScreenTransitionOverlay phase={transitionPhase} />}
        searchResultsSlot={
          <GlobalSearchDropdown
            query={searchQuery}
            onSelect={(targetRoute, id) =>
              navigateWithIntent({ route: targetRoute, kind: "open", entityId: id })
            }
            onClear={() => setSearchQuery("")}
            onUnauthorized={handleSessionExpired}
          />
        }
        onNavigate={navigate}
        onPrimaryAction={handlePrimaryAction}
        onChangePassword={() => {
          setBanner(null);
          setPasswordOpen(true);
        }}
        onLogout={handleLogout}
      >
        {banner ? (
          <div
            role="status"
            className="mx-auto mb-6 flex max-w-6xl items-center justify-between gap-3 border border-foreground bg-muted px-4 py-3 text-sm font-semibold"
          >
            <span className="min-w-0 break-words">{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="min-h-11 shrink-0 cursor-pointer px-2 text-xs font-extrabold underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <ScreenTransitionContent phase={transitionPhase}>
          <Suspense fallback={<ScreenFallback label={renderedRoute} />}>
            {renderedRoute === "home" ? <HomeScreen /> : null}
            {renderedRoute === "clients" ? <ClientsScreen /> : null}
            {renderedRoute === "projects" ? <ProjectsScreen /> : null}
            {renderedRoute === "tasks" ? <TasksScreen /> : null}
            {renderedRoute === "meetings" ? <MeetingsScreen /> : null}
            {renderedRoute === "money" ? <MoneyScreen /> : null}
          </Suspense>
        </ScreenTransitionContent>
      </DashboardShell>

      <UndoToast
        item={undoItem}
        durationMs={8000}
        onUndo={() => void handleUndo()}
        onDismiss={dismissUndo}
      />

      {passwordOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-dialog-title"
          className="on-white fixed inset-0 z-[98] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPasswordOpen(false)}
        >
          <Card
            className="admin-card-cut w-full max-w-md border-2 border-foreground bg-background text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <CardContent className="flex flex-col gap-5 p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-extrabold uppercase tracking-[0.1em] text-muted-foreground">
                    Account
                  </p>
                  <h2
                    id="admin-dialog-title"
                    className="text-xl font-bold tracking-tight"
                  >
                    Change password
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setPasswordOpen(false)}
                  aria-label="Close dialog"
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border-2 border-foreground text-foreground hover:bg-foreground hover:text-background"
                >
                  <X aria-hidden="true" className="h-5 w-5" />
                </button>
              </div>
              <ChangePasswordForm
                onSuccess={(updated) => {
                  setUser(updated);
                  setPasswordOpen(false);
                  setBanner("Password updated. All other sessions have been signed out.");
                }}
                onUnauthorized={handleSessionExpired}
              />
            </CardContent>
          </Card>
        </div>
      ) : null}
    </WorkspaceProvider>
  );
}
