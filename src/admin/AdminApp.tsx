import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AdminIntro, AdminWipe } from "./components/admin-chrome";
import { DashboardShell } from "./components/dashboard-shell";
import {
  SAMPLE_USER,
  getNavItem,
  readAdminRoute,
  type AdminRoute,
} from "./lib/routes";
import { KitScreen } from "./screens/kit-screen";
import { LoginScreen } from "./screens/login-screen";
import { WorkspaceScreen } from "./screens/workspace-screens";

type PanelState =
  | null
  | { kind: "action"; route: AdminRoute }
  | { kind: "password" };

export default function AdminApp() {
  const [signedIn, setSignedIn] = useState(false);
  const [isKit, setIsKit] = useState(
    () => import.meta.env.DEV && window.location.hash === "#kit",
  );
  const [route, setRoute] = useState<AdminRoute>(() =>
    readAdminRoute(window.location.hash),
  );
  const [wipeKey, setWipeKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [panel, setPanel] = useState<PanelState>(null);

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

  const handleDevLogin = useCallback(() => {
    if (!import.meta.env.DEV) return;
    setSignedIn(true);
    if (!window.location.hash) {
      window.location.hash = "#home";
    }
  }, []);

  const handleLogout = useCallback(() => {
    setPanel(null);
    setSearchQuery("");
    setSignedIn(false);
  }, []);

  // Dev-only component kit route (/admin#kit). Eliminated in production builds.
  if (import.meta.env.DEV && isKit) {
    return <KitScreen />;
  }

  // Production builds always show LoginScreen in Phase 2/3 (no real auth yet).
  if (!signedIn || !import.meta.env.DEV) {
    return <LoginScreen onDevLogin={handleDevLogin} />;
  }

  return (
    <>
      <AdminIntro />
      <AdminWipe transitionKey={wipeKey} />
      <DashboardShell
        route={route}
        user={SAMPLE_USER}
        sampleDataMode
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNavigate={navigate}
        onPrimaryAction={(targetRoute) =>
          setPanel({ kind: "action", route: targetRoute })
        }
        onChangePassword={() => setPanel({ kind: "password" })}
        onLogout={handleLogout}
      >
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
          aria-labelledby="admin-preview-dialog-title"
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
                    Sample data preview
                  </p>
                  <h2
                    id="admin-preview-dialog-title"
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
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Real password changes with scrypt hashing arrive in Phase 5.
                  </p>
                  <Field>
                    <FieldLabel htmlFor="preview-current-password">
                      Current password
                    </FieldLabel>
                    <Input id="preview-current-password" type="password" disabled placeholder="Phase 5" />
                  </Field>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    This form will save to Neon Postgres once the admin API is connected in Phase 6.
                  </p>
                  <Field>
                    <FieldLabel htmlFor="preview-item-note">Notes</FieldLabel>
                    <Textarea
                      id="preview-item-note"
                      rows={3}
                      disabled
                      placeholder="Not connected yet (Phase 2 preview)"
                    />
                  </Field>
                </div>
              )}

              <Button
                type="button"
                onClick={() => setPanel(null)}
                className="admin-btn-compact self-end"
              >
                Got it
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </>
  );
}
