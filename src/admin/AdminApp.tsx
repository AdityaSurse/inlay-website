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
import { AdminIntro, AdminWipe } from "./components/admin-chrome";
import { DashboardShell } from "./components/dashboard-shell";
import { GlobalSearchDropdown } from "./components/global-search";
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

// Lazy-load each screen so its code only downloads when opened.
const HomeScreen = lazy(() => import("./screens/home-screen"));
const ClientsScreen = lazy(() => import("./screens/clients-screen"));
const ProjectsScreen = lazy(() => import("./screens/projects-screen"));
const TasksScreen = lazy(() => import("./screens/tasks-screen"));
const MeetingsScreen = lazy(() => import("./screens/meetings-screen"));
const MoneyScreen = lazy(() => import("./screens/money-screen"));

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
  const [route, setRoute] = useState<AdminRoute>(() =>
    readAdminRoute(window.location.hash),
  );
  const [wipeKey, setWipeKey] = useState(0);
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

  const navigate = useCallback((next: AdminRoute) => {
    setRoute((prev) => {
      if (prev === next) return prev;
      setWipeKey((k) => k + 1);
      return next;
    });
    const nextHash = `#${next}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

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
    setPendingRoute(route);
    clearPrivateState();
    setSessionMessage("Your session ended. Log in again to continue.");
    setAuthStatus("signed_out");
  }, [route, clearPrivateState]);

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
      setRoute((prev) => {
        if (prev === next) return prev;
        setWipeKey((k) => k + 1);
        return next;
      });
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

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
        setRoute(pendingRoute);
        window.location.hash = `#${pendingRoute}`;
        setPendingRoute(null);
      } else if (!window.location.hash || window.location.hash === "#kit") {
        setRoute("home");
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
      <AdminWipe transitionKey={wipeKey} />
      <DashboardShell
        route={route}
        badgeCounts={{ clients: newEnquiriesCount }}
        user={{
          initials: getInitials(user.name),
          name: user.name,
          role: user.roleTitle,
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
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

        <Suspense fallback={<ScreenFallback label={route} />}>
          {route === "home" ? <HomeScreen /> : null}
          {route === "clients" ? <ClientsScreen /> : null}
          {route === "projects" ? <ProjectsScreen /> : null}
          {route === "tasks" ? <TasksScreen /> : null}
          {route === "meetings" ? <MeetingsScreen /> : null}
          {route === "money" ? <MoneyScreen /> : null}
        </Suspense>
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
