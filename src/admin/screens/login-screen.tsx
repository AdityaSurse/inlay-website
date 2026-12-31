import {
  Suspense,
  lazy,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { Eye, EyeOff } from "lucide-react";
import { Heading } from "@/components/site/heading";
import { Mark } from "@/components/site/mark";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MagneticButton } from "@/components/ui/magnetic-button";

const LazyFluidCursor = lazy(() =>
  import("@/components/ui/fancy-fluid-cursor").then((mod) => ({
    default: mod.FluidCursor,
  })),
);

function shouldShowDesktopFluid(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const desktop = window.matchMedia("(min-width: 768px) and (pointer: fine)").matches;
  return !reduced && desktop;
}

interface LoginScreenProps {
  onDevLogin: () => void;
}

export function LoginScreen({ onDevLogin }: LoginScreenProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showFluid, setShowFluid] = useState(false);

  useEffect(() => {
    const update = () => setShowFluid(shouldShowDesktopFluid());
    update();
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktopQuery = window.matchMedia("(min-width: 768px) and (pointer: fine)");
    reducedQuery.addEventListener("change", update);
    desktopQuery.addEventListener("change", update);
    return () => {
      reducedQuery.removeEventListener("change", update);
      desktopQuery.removeEventListener("change", update);
    };
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Phase 2 preview only: real authentication arrives in Phase 5.
    // In every deployed build, this button intentionally does nothing.
    if (!import.meta.env.DEV) return;
    onDevLogin();
  };

  return (
    <main className="on-black admin-root relative flex min-h-svh w-full items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground sm:px-6">
      {showFluid ? (
        <div aria-hidden="true" className="fixed inset-0 z-0">
          <Suspense fallback={null}>
            <LazyFluidCursor
              fluidColors={["#ffffff", "#9a9a9a", "#5c5c5c"]}
              colorIntensity={0.32}
              densityDissipation={2.5}
              curl={8}
              splatRadius={0.28}
              splatOnMount
              autoSplat
              autoSplatInterval={2800}
              simResolution={128}
              dyeResolution={1024}
            />
          </Suspense>
        </div>
      ) : null}

      <div className="relative z-10 w-full max-w-md">
        <Card className="admin-card-cut-lg border-2 border-white bg-black/95 text-white">
          <CardContent className="flex flex-col gap-7 p-6 sm:p-10">
            <div className="flex flex-col gap-5">
              <Mark className="h-16 w-16 text-white sm:h-20 sm:w-20" />
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  Inlay team workspace
                </p>
                <Heading as="h1" className="d-md text-white">
                  Welcome back.
                </Heading>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
              <Field>
                <FieldLabel htmlFor="admin-login-email">Email</FieldLabel>
                <Input
                  id="admin-login-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@inlay.solutions"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="admin-login-password">Password</FieldLabel>
                <div className="relative">
                  <Input
                    id="admin-login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="pr-14"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-0 top-0 flex h-13 w-13 cursor-pointer items-center justify-center text-foreground hover:bg-muted"
                  >
                    {showPassword ? (
                      <EyeOff aria-hidden="true" className="h-5 w-5" />
                    ) : (
                      <Eye aria-hidden="true" className="h-5 w-5" />
                    )}
                  </button>
                </div>
              </Field>

              <MagneticButton
                type="submit"
                strength={0.18}
                className="btn btn-solid mt-2 w-full"
              >
                Log in
              </MagneticButton>

              {import.meta.env.DEV ? (
                <p className="text-center text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                  Local dev preview · opens sample data
                </p>
              ) : null}
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
