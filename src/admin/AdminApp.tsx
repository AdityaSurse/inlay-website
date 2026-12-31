import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { Mark } from "@/components/site/mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { AdminIntro, AdminWipe } from "./components/admin-chrome";
import { DashboardShell } from "./components/dashboard-shell";
import { fetchMe, logoutRequest, type AuthUser } from "./lib/auth-api";
import {
  getInitials,
  getNavItem,
  readAdminRoute,
  type AdminRoute,
} from "./lib/routes";
import {
  ChangePasswordForm,
  ForcedPasswordChangeScreen,
} from "./screens/change-password-screen";
import { KitScreen } from "./screens/kit-screen";
import { LoginScreen } from "./screens/login-screen";
import { WorkspaceScreen } from "./screens/workspace-screens";

type PanelState =
  | null
  | { kind: "action"; route: AdminRoute }
  | { kind: "password" };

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
  const [panel, setPanel] = useState<PanelState>(null);
  const [passwordSavedNotice, setPasswordSavedNotice] = useState(false);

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
    if (!panel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPanel(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panel]);

  const handleSessionExpired = useCallback(() => {
    setPendingRoute(route);
    setPanel(null);
    setUser(null);
    setSessionMessage("Your session ended. Log in again to continue.");
    setAuthStatus("signed_out");
  }, [route]);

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
    setPanel(null);
    setSearchQuery("");
    setPasswordSavedNotice(false);
    setUser(null);
    setSessionMessage(null);
    setAuthStatus("signed_out");
  }, []);

  // Dev-only component kit route (/admin#kit). Eliminated in production builds.
  if (import.meta.env.DEV && isKit) {
    return <KitScreen />;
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

  if (authStatus === "signed_out" || !user) {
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
    <>
      <AdminIntro />
      <AdminWipe transitionKey={wipeKey} />
      <DashboardShell
        route={route}
        user={{
          initials: getInitials(user.name),
          name: user.name,
          role: user.roleTitle,
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNavigate={navigate}
        onPrimaryAction={(targetRoute) =>
          setPanel({ kind: "action", route: targetRoute })
        }
        onChangePassword={() => {
          setPasswordSavedNotice(false);
          setPanel({ kind: "password" });
        }}
        onLogout={handleLogout}
      >
        {passwordSavedNotice ? (
          <div
            role="status"
            className="mx-auto mb-6 flex max-w-6xl items-center justify-between gap-3 border border-foreground bg-muted px-4 py-3 text-sm font-semibold"
          >
            <span>Password updated. All other sessions have been signed out.</span>
            <button
              type="button"
              onClick={() => setPasswordSavedNotice(false)}
              className="min-h-11 cursor-pointer px-2 text-xs font-extrabold underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <WorkspaceScreen
          route={route}
          searchQuery={searchQuery}
          onNavigate={navigate}
          onPrimaryAction={(targetRoute) =>
            setPanel({ kind: "action", route: targetRoute })
          }
        />
      </DashboardShell>

      {panel ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-dialog-title"
          className="on-white fixed inset-0 z-[98] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPanel(null)}
        >
          <Card
            className="admin-card-cut w-full max-w-md border-2 border-foreground bg-background text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            <CardContent className="flex flex-col gap-5 p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-extrabold uppercase tracking-[0.1em] text-muted-foreground">
                    {panel.kind === "password" ? "Account" : "Coming in Phase 6"}
                  </p>
                  <h2
                    id="admin-dialog-title"
                    className="text-xl font-bold tracking-tight"
                  >
                    {panel.kind === "password"
                      ? "Change password"
                      : getNavItem(panel.route).primaryAction}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setPanel(null)}
                  aria-label="Close dialog"
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border-2 border-foreground text-foreground hover:bg-foreground hover:text-background"
                >
                  <X aria-hidden="true" className="h-5 w-5" />
                </button>
              </div>

              {panel.kind === "password" ? (
                <ChangePasswordForm
                  onSuccess={(updated) => {
                    setUser(updated);
                    setPanel(null);
                    setPasswordSavedNotice(true);
                  }}
                  onUnauthorized={handleSessionExpired}
                />
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Saving records here connects to the Neon database in Phase 6.
                  </p>
                  <Field>
                    <FieldLabel htmlFor="preview-item-note">Notes</FieldLabel>
                    <Textarea
                      id="preview-item-note"
                      rows={3}
                      disabled
                      placeholder="Available in Phase 6"
                    />
                  </Field>
                  <Button
                    type="button"
                    onClick={() => setPanel(null)}
                    className="admin-btn-compact self-end"
                  >
                    Got it
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </>
  );
}
