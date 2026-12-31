import { useState, type FormEvent } from "react";
import { Eye, EyeOff, LogOut } from "lucide-react";
import { Heading } from "@/components/site/heading";
import { Mark } from "@/components/site/mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { changePasswordRequest, type AuthUser } from "../lib/auth-api";

interface ChangePasswordFormProps {
  onSuccess: (user: AuthUser) => void;
  onUnauthorized: () => void;
  submitLabel?: string;
}

export function ChangePasswordForm({
  onSuccess,
  onUnauthorized,
  submitLabel = "Save new password",
}: ChangePasswordFormProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Please fill in all three password fields.");
      return;
    }
    if (newPassword.length < 12) {
      setError("New password must be at least 12 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The two new passwords do not match.");
      return;
    }

    setPending(true);
    setError(null);
    const result = await changePasswordRequest(currentPassword, newPassword);
    setPending(false);

    if (!result.ok) {
      if (result.status === 401 && result.error === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(result.message);
      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    onSuccess(result.data.user);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <Field>
        <FieldLabel htmlFor="cp-current">Current password</FieldLabel>
        <Input
          id="cp-current"
          name="currentPassword"
          type={showPasswords ? "text" : "password"}
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          disabled={pending}
          required
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="cp-new">New password</FieldLabel>
        <Input
          id="cp-new"
          name="newPassword"
          type={showPasswords ? "text" : "password"}
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          disabled={pending}
          placeholder="At least 12 characters (spaces allowed)"
          required
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="cp-confirm">Confirm new password</FieldLabel>
        <Input
          id="cp-confirm"
          name="confirmPassword"
          type={showPasswords ? "text" : "password"}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          disabled={pending}
          required
        />
      </Field>

      <button
        type="button"
        onClick={() => setShowPasswords((prev) => !prev)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 self-start text-sm font-semibold underline underline-offset-4"
      >
        {showPasswords ? (
          <>
            <EyeOff aria-hidden="true" className="h-4 w-4" />
            <span>Hide passwords</span>
          </>
        ) : (
          <>
            <Eye aria-hidden="true" className="h-4 w-4" />
            <span>Show passwords</span>
          </>
        )}
      </button>

      <p className="text-xs text-muted-foreground">
        Use at least 12 characters. Spaces and pasting are allowed. Avoid your
        name, email, &ldquo;inlay&rdquo;, and common passwords.
      </p>

      {error ? (
        <p
          role="alert"
          className="border border-foreground bg-muted px-4 py-3 text-sm font-semibold text-foreground"
        >
          {error}
        </p>
      ) : null}

      <Button type="submit" loading={pending} className="w-full">
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

export function ForcedPasswordChangeScreen({
  user,
  onSuccess,
  onLogout,
  onUnauthorized,
}: {
  user: AuthUser;
  onSuccess: (updated: AuthUser) => void;
  onLogout: () => void;
  onUnauthorized: () => void;
}) {
  return (
    <main className="on-black admin-root flex min-h-svh w-full items-center justify-center bg-background px-4 py-10 text-foreground sm:px-6">
      <div className="w-full max-w-md">
        <Card className="admin-card-cut-lg border-2 border-white bg-black text-white">
          <CardContent className="flex flex-col gap-6 p-6 sm:p-10">
            <div className="flex flex-col gap-4">
              <Mark className="h-14 w-14 text-white" />
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  First login · {user.email}
                </p>
                <Heading as="h1" className="d-md text-white">
                  Choose your password.
                </Heading>
                <p className="text-sm text-muted-foreground">
                  You must replace your temporary password before opening the
                  dashboard.
                </p>
              </div>
            </div>

            <ChangePasswordForm
              onSuccess={onSuccess}
              onUnauthorized={onUnauthorized}
              submitLabel="Save password and continue"
            />

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 border border-border px-4 text-sm font-semibold text-foreground hover:border-white hover:bg-muted"
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />
              <span>Log out</span>
            </button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
